// Package middleware provides panic recovery, request logs, CORS, and a basic rate limit.
package middleware

import (
	"log/slog"
	"net"
	"net/http"
	"net/netip"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/httperr"
)

// RecoverPanic logs panics and returns a generic 500.
func RecoverPanic(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if recovered := recover(); recovered != nil {
				slog.Error("panic recovered", "error", recovered, "method", r.Method, "uri", r.URL.RequestURI())
				httperr.WriteProblem(
					w,
					http.StatusInternalServerError,
					"internal_error",
					"Internal Server Error",
					"The server encountered an unexpected error.",
					nil,
				)
			}
		}()
		next.ServeHTTP(w, r)
	})
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (r *statusRecorder) WriteHeader(status int) {
	r.status = status
	r.ResponseWriter.WriteHeader(status)
}

// LogRequest writes one JSON log line per request.
func LogRequest(logger *slog.Logger) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			start := time.Now()
			recorder := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
			next.ServeHTTP(recorder, r)
			logger.Info("request",
				"method", r.Method,
				"uri", r.URL.RequestURI(),
				"status", recorder.status,
				"duration_ms", time.Since(start).Milliseconds(),
			)
		})
	}
}

// EnableCORS allows the configured browser origins to call the API.
func EnableCORS(origins []string) func(http.Handler) http.Handler {
	allowed := make(map[string]struct{}, len(origins))
	for _, origin := range origins {
		allowed[origin] = struct{}{}
	}
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			origin := r.Header.Get("Origin")
			if _, ok := allowed[origin]; ok {
				w.Header().Set("Access-Control-Allow-Origin", origin)
				w.Header().Set("Vary", "Origin")
				w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS")
				w.Header().Set("Access-Control-Allow-Headers", "Accept, Content-Type, Authorization")
				w.Header().Set("Access-Control-Expose-Headers", "WWW-Authenticate, Retry-After")
			}
			if r.Method == http.MethodOptions {
				w.WriteHeader(http.StatusNoContent)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

const defaultMaxVisitors = 10_000

type bucket struct {
	count int
	reset time.Time
}

type rateLimitOptions struct {
	now           func() time.Time
	maxVisitors   int
	sweepInterval time.Duration
	keyFn         func(*http.Request) string
}

type rateLimiter struct {
	limit         int
	window        time.Duration
	now           func() time.Time
	maxVisitors   int
	sweepInterval time.Duration
	keyFn         func(*http.Request) string

	mu            sync.Mutex
	visitors      map[string]bucket
	lastSweep     time.Time
	earliestReset time.Time
}

func newRateLimiter(limit int, window time.Duration, opts rateLimitOptions) *rateLimiter {
	if opts.now == nil {
		opts.now = time.Now
	}
	if opts.maxVisitors <= 0 {
		opts.maxVisitors = defaultMaxVisitors
	}
	if opts.sweepInterval <= 0 {
		opts.sweepInterval = window
	}
	return &rateLimiter{
		limit:         limit,
		window:        window,
		now:           opts.now,
		maxVisitors:   opts.maxVisitors,
		sweepInterval: opts.sweepInterval,
		keyFn:         opts.keyFn,
		visitors:      make(map[string]bucket),
	}
}

// RateLimit rejects clients that exceed limit requests inside window.
func RateLimit(limit int, window time.Duration) func(http.Handler) http.Handler {
	return RateLimitByKey(limit, window, nil)
}

// RateLimitByKey rejects callers that exceed limit requests inside window,
// partitioning buckets by keyFn and falling back to client IP when keyFn is
// nil or returns an empty string.
func RateLimitByKey(limit int, window time.Duration, keyFn func(*http.Request) string) func(http.Handler) http.Handler {
	return newRateLimiter(limit, window, rateLimitOptions{keyFn: keyFn}).handler()
}

func (rl *rateLimiter) keyFor(r *http.Request) string {
	if rl.keyFn == nil {
		return clientIP(r)
	}
	if key := rl.keyFn(r); key != "" {
		return "custom:" + key
	}
	return "ip:" + clientIP(r)
}

func (rl *rateLimiter) handler() func(http.Handler) http.Handler {
	if rl.limit <= 0 || rl.window <= 0 {
		return func(next http.Handler) http.Handler {
			return next
		}
	}
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			allowed, resetAt, now := rl.allow(rl.keyFor(r))
			if !allowed {
				w.Header().Set("Retry-After", strconv.FormatInt(retryAfterSeconds(resetAt, now), 10))
				httperr.WriteProblem(
					w,
					http.StatusTooManyRequests,
					"rate_limited",
					"Too Many Requests",
					"Request rate limit exceeded.",
					nil,
				)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

func (rl *rateLimiter) allow(key string) (allowed bool, resetAt, now time.Time) {
	now = rl.now()

	rl.mu.Lock()
	defer rl.mu.Unlock()

	if rl.lastSweep.IsZero() {
		rl.lastSweep = now
	}
	swept := false
	if now.Sub(rl.lastSweep) >= rl.sweepInterval {
		rl.evictExpiredLocked(now)
		swept = true
	}

	state, exists := rl.visitors[key]
	if !exists && len(rl.visitors) >= rl.maxVisitors {
		if !swept && (rl.earliestReset.IsZero() || !now.Before(rl.earliestReset)) {
			rl.evictExpiredLocked(now)
		}
		if len(rl.visitors) >= rl.maxVisitors {
			resetAt = rl.earliestReset
			if resetAt.IsZero() {
				resetAt = now.Add(rl.window)
			}
			return false, resetAt, now
		}
	}

	if !exists || !now.Before(state.reset) {
		state = bucket{reset: now.Add(rl.window)}
		if rl.earliestReset.IsZero() || state.reset.Before(rl.earliestReset) {
			rl.earliestReset = state.reset
		}
	}
	state.count++
	rl.visitors[key] = state

	return state.count <= rl.limit, state.reset, now
}

func (rl *rateLimiter) evictExpiredLocked(now time.Time) {
	var earliest time.Time
	for key, b := range rl.visitors {
		if !now.Before(b.reset) {
			delete(rl.visitors, key)
			continue
		}
		if earliest.IsZero() || b.reset.Before(earliest) {
			earliest = b.reset
		}
	}
	rl.lastSweep = now
	rl.earliestReset = earliest
}

func retryAfterSeconds(reset, now time.Time) int64 {
	remaining := reset.Sub(now)
	if remaining <= time.Second {
		return 1
	}
	seconds := int64(remaining / time.Second)
	if remaining%time.Second != 0 {
		seconds++
	}
	return seconds
}

// clientIP extracts the client IP appended by the outermost trusted proxy
// (Cloud Run appends the real client IP as the rightmost X-Forwarded-For entry).
func clientIP(r *http.Request) string {
	values := r.Header.Values("X-Forwarded-For")
	for i := len(values) - 1; i >= 0; i-- {
		parts := strings.Split(values[i], ",")
		for j := len(parts) - 1; j >= 0; j-- {
			token := strings.TrimSpace(parts[j])
			if token == "" {
				continue
			}
			addr, err := netip.ParseAddr(token)
			if err != nil {
				return clientHost(r.RemoteAddr)
			}
			return addr.Unmap().String()
		}
	}
	return clientHost(r.RemoteAddr)
}

func clientHost(remoteAddr string) string {
	trimmed := strings.TrimSpace(remoteAddr)
	host, _, err := net.SplitHostPort(trimmed)
	if err != nil {
		host = trimmed
	}
	host = strings.TrimSpace(host)
	if addr, parseErr := netip.ParseAddr(host); parseErr == nil {
		return addr.Unmap().String()
	}
	if host != "" {
		return host
	}
	return trimmed
}
