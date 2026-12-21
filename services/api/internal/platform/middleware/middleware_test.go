package middleware

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

type fakeClock struct {
	mu  sync.Mutex
	now time.Time
}

func newFakeClock(initial time.Time) *fakeClock {
	return &fakeClock{now: initial}
}

func (c *fakeClock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.now
}

func (c *fakeClock) Advance(d time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.now = c.now.Add(d)
}

func okHandler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
}

func performRequest(h http.Handler, remoteAddr string, xff ...string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodGet, "/test", nil)
	req.RemoteAddr = remoteAddr
	for _, v := range xff {
		req.Header.Add("X-Forwarded-For", v)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestRateLimitEnforcementAndProblemDetail(t *testing.T) {
	t.Parallel()

	clock := newFakeClock(time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC))
	rl := newRateLimiter(3, time.Minute, rateLimitOptions{now: clock.Now})
	h := rl.handler()(okHandler())

	for i := 1; i <= 3; i++ {
		rec := performRequest(h, "192.0.2.10:1234")
		if rec.Code != http.StatusOK {
			t.Fatalf("request %d status = %d, want %d", i, rec.Code, http.StatusOK)
		}
	}

	clock.Advance(10 * time.Second)
	rec := performRequest(h, "192.0.2.10:1234")
	if got := rec.Header().Get("Retry-After"); got != "50" {
		t.Fatalf("Retry-After = %q, want %q", got, "50")
	}
	assertProblemDetail(
		t,
		rec,
		http.StatusTooManyRequests,
		"rate_limited",
		"Too Many Requests",
		"Request rate limit exceeded.",
	)
}

func TestRetryAfterSecondsAndHeader(t *testing.T) {
	t.Parallel()

	base := time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC)
	tests := []struct {
		name      string
		remaining time.Duration
		want      int64
	}{
		{name: "exact 60s", remaining: 60 * time.Second, want: 60},
		{name: "fractional 59.1s rounds up", remaining: 59*time.Second + 100*time.Millisecond, want: 60},
		{name: "fractional 1.001s rounds up", remaining: time.Second + time.Millisecond, want: 2},
		{name: "exact 1s", remaining: time.Second, want: 1},
		{name: "sub-second 1ms clamps to 1", remaining: time.Millisecond, want: 1},
		{name: "zero clamps to 1", remaining: 0, want: 1},
		{name: "negative clamps to 1", remaining: -5 * time.Second, want: 1},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			reset := base.Add(tt.remaining)
			if got := retryAfterSeconds(reset, base); got != tt.want {
				t.Fatalf("retryAfterSeconds(%v) = %d, want %d", tt.remaining, got, tt.want)
			}
		})
	}

	t.Run("HTTP Retry-After reflects remaining window", func(t *testing.T) {
		t.Parallel()
		clock := newFakeClock(base)
		rl := newRateLimiter(1, time.Minute, rateLimitOptions{now: clock.Now})
		h := rl.handler()(okHandler())

		if rec := performRequest(h, "192.0.2.1:1000"); rec.Code != http.StatusOK {
			t.Fatalf("initial status = %d, want 200", rec.Code)
		}

		steps := []struct {
			advance time.Duration
			want    string
		}{
			{advance: 0, want: "60"},
			{advance: 900 * time.Millisecond, want: "60"},
			{advance: 58*time.Second + 99*time.Millisecond, want: "2"},
			{advance: time.Millisecond, want: "1"},
			{advance: 999 * time.Millisecond, want: "1"},
		}
		for _, step := range steps {
			clock.Advance(step.advance)
			rec := performRequest(h, "192.0.2.1:1000")
			if rec.Code != http.StatusTooManyRequests {
				t.Fatalf("status = %d, want 429", rec.Code)
			}
			if got := rec.Header().Get("Retry-After"); got != step.want {
				t.Fatalf("Retry-After = %q, want %q", got, step.want)
			}
		}
	})
}

func TestRateLimitWindowResetBoundary(t *testing.T) {
	t.Parallel()

	clock := newFakeClock(time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC))
	window := 10 * time.Second
	rl := newRateLimiter(2, window, rateLimitOptions{now: clock.Now})
	h := rl.handler()(okHandler())

	for i := 0; i < 2; i++ {
		if rec := performRequest(h, "192.0.2.2:1111"); rec.Code != http.StatusOK {
			t.Fatalf("request %d status = %d, want 200", i+1, rec.Code)
		}
	}

	// Just before reset (reset - 1ns): still limited.
	clock.Advance(window - time.Nanosecond)
	if rec := performRequest(h, "192.0.2.2:1111"); rec.Code != http.StatusTooManyRequests {
		t.Fatalf("just before reset status = %d, want 429", rec.Code)
	}

	// At exact reset boundary (now == reset): window resets.
	clock.Advance(time.Nanosecond)
	if rec := performRequest(h, "192.0.2.2:1111"); rec.Code != http.StatusOK {
		t.Fatalf("at exact reset status = %d, want 200", rec.Code)
	}
}

func TestClientIPParsingAndIsolation(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name       string
		remoteAddr string
		xff        []string
		want       string
	}{
		{
			name:       "single IPv4 in XFF",
			remoteAddr: "127.0.0.1:8080",
			xff:        []string{"203.0.113.10"},
			want:       "203.0.113.10",
		},
		{
			name:       "spoofed leftmost prefix ignored",
			remoteAddr: "127.0.0.1:8080",
			xff:        []string{"10.0.0.1, 198.51.100.7, 203.0.113.10"},
			want:       "203.0.113.10",
		},
		{
			name:       "multiple XFF header lines uses rightmost of last header",
			remoteAddr: "127.0.0.1:8080",
			xff:        []string{"10.0.0.1, 198.51.100.2", "203.0.113.10"},
			want:       "203.0.113.10",
		},
		{
			name:       "trailing empty token skipped",
			remoteAddr: "127.0.0.1:8080",
			xff:        []string{"203.0.113.10, "},
			want:       "203.0.113.10",
		},
		{
			name:       "empty/whitespace-only trailing XFF header line skipped",
			remoteAddr: "127.0.0.1:8080",
			xff:        []string{"203.0.113.10", " , "},
			want:       "203.0.113.10",
		},
		{
			name:       "XFF token with port falls back to RemoteAddr",
			remoteAddr: "192.0.2.55:4321",
			xff:        []string{"203.0.113.10:8080"},
			want:       "192.0.2.55",
		},
		{
			name:       "IPv6 canonicalized",
			remoteAddr: "127.0.0.1:8080",
			xff:        []string{"2001:0db8::1"},
			want:       "2001:db8::1",
		},
		{
			name:       "IPv4-mapped IPv6 unmapped",
			remoteAddr: "127.0.0.1:8080",
			xff:        []string{"::ffff:203.0.113.10"},
			want:       "203.0.113.10",
		},
		{
			name:       "invalid rightmost token falls back to RemoteAddr without trusting left",
			remoteAddr: "192.0.2.55:4321",
			xff:        []string{"10.0.0.1, not-an-ip"},
			want:       "192.0.2.55",
		},
		{
			name:       "invalid rightmost in second header does not scan first header",
			remoteAddr: "192.0.2.55:4321",
			xff:        []string{"203.0.113.10", "not-an-ip"},
			want:       "192.0.2.55",
		},
		{
			name:       "missing header IPv4 with port",
			remoteAddr: "192.0.2.1:1234",
			want:       "192.0.2.1",
		},
		{
			name:       "missing header IPv6 with port",
			remoteAddr: "[2001:0db8::1]:8080",
			want:       "2001:db8::1",
		},
		{
			name:       "missing header IPv4-mapped IPv6 with port unmapped",
			remoteAddr: "[::ffff:192.0.2.1]:8080",
			want:       "192.0.2.1",
		},
		{
			name:       "missing header bare IPv4",
			remoteAddr: "192.0.2.1",
			want:       "192.0.2.1",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			req := httptest.NewRequest(http.MethodGet, "/", nil)
			req.RemoteAddr = tt.remoteAddr
			for _, v := range tt.xff {
				req.Header.Add("X-Forwarded-For", v)
			}
			if got := clientIP(req); got != tt.want {
				t.Fatalf("clientIP() = %q, want %q", got, tt.want)
			}
		})
	}

	t.Run("spoofed prefix shares bucket and canonical forms share bucket", func(t *testing.T) {
		t.Parallel()
		clock := newFakeClock(time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC))
		rl := newRateLimiter(2, time.Minute, rateLimitOptions{now: clock.Now})
		h := rl.handler()(okHandler())

		if rec := performRequest(h, "10.1.0.1:9000", "1.1.1.1, 203.0.113.10"); rec.Code != http.StatusOK {
			t.Fatalf("first status = %d, want 200", rec.Code)
		}
		if rec := performRequest(h, "10.1.0.2:9001", "8.8.8.8, ::ffff:203.0.113.10"); rec.Code != http.StatusOK {
			t.Fatalf("second status = %d, want 200", rec.Code)
		}
		if rec := performRequest(h, "10.1.0.3:9002", "9.9.9.9, 203.0.113.10"); rec.Code != http.StatusTooManyRequests {
			t.Fatalf("third status = %d, want 429", rec.Code)
		}

		// Canonical IPv6 matches non-canonical IPv6.
		if rec := performRequest(h, "10.1.0.1:9000", "2001:0db8::1"); rec.Code != http.StatusOK {
			t.Fatalf("ipv6 first status = %d, want 200", rec.Code)
		}
		if rec := performRequest(h, "10.1.0.1:9000", "2001:db8::1"); rec.Code != http.StatusOK {
			t.Fatalf("ipv6 second status = %d, want 200", rec.Code)
		}
		if rec := performRequest(h, "10.1.0.1:9000", "2001:db8::1"); rec.Code != http.StatusTooManyRequests {
			t.Fatalf("ipv6 third status = %d, want 429", rec.Code)
		}
	})

	t.Run("distinct forwarded IPs behind same RemoteAddr get independent buckets", func(t *testing.T) {
		t.Parallel()
		clock := newFakeClock(time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC))
		rl := newRateLimiter(1, time.Minute, rateLimitOptions{now: clock.Now})
		h := rl.handler()(okHandler())

		const proxyAddr = "169.254.1.1:8080"
		if rec := performRequest(h, proxyAddr, "203.0.113.1"); rec.Code != http.StatusOK {
			t.Fatalf("ip1 first = %d, want 200", rec.Code)
		}
		if rec := performRequest(h, proxyAddr, "203.0.113.1"); rec.Code != http.StatusTooManyRequests {
			t.Fatalf("ip1 second = %d, want 429", rec.Code)
		}
		if rec := performRequest(h, proxyAddr, "203.0.113.2"); rec.Code != http.StatusOK {
			t.Fatalf("ip2 first = %d, want 200", rec.Code)
		}
	})
}

func TestPeriodicExpiredBucketSweep(t *testing.T) {
	t.Parallel()

	clock := newFakeClock(time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC))
	window := 10 * time.Second
	sweepInterval := 15 * time.Second
	rl := newRateLimiter(2, window, rateLimitOptions{
		now:           clock.Now,
		sweepInterval: sweepInterval,
	})
	h := rl.handler()(okHandler())

	// Seed two visitors at T=0 (expire at T=10s).
	performRequest(h, "192.0.2.1:1000")
	performRequest(h, "192.0.2.2:1000")

	// Seed an active visitor at T=8s (expires at T=18s).
	clock.Advance(8 * time.Second)
	performRequest(h, "192.0.2.3:1000")

	rl.mu.Lock()
	if got := len(rl.visitors); got != 3 {
		rl.mu.Unlock()
		t.Fatalf("visitors before sweep = %d, want 3", got)
	}
	rl.mu.Unlock()

	// Advance to T=15s (sweepInterval elapsed; .1 and .2 expired, .3 and new .4 active).
	clock.Advance(7 * time.Second)
	performRequest(h, "192.0.2.4:1000")

	rl.mu.Lock()
	gotLen := len(rl.visitors)
	_, has3 := rl.visitors["192.0.2.3"]
	_, has4 := rl.visitors["192.0.2.4"]
	rl.mu.Unlock()

	if gotLen != 2 {
		t.Fatalf("visitors after sweep = %d, want 2", gotLen)
	}
	if !has3 || !has4 {
		t.Fatalf("expected active visitors .3 and .4 to survive, has3=%v has4=%v", has3, has4)
	}
}

func TestHardCapMaxVisitors(t *testing.T) {
	t.Parallel()

	clock := newFakeClock(time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC))
	window := 10 * time.Second
	rl := newRateLimiter(2, window, rateLimitOptions{
		now:           clock.Now,
		maxVisitors:   2,
		sweepInterval: time.Hour,
	})
	h := rl.handler()(okHandler())

	// Fill cap: visitor A at T=0 (reset T=10s), visitor B at T=3s (reset T=13s).
	if rec := performRequest(h, "192.0.2.1:1000"); rec.Code != http.StatusOK {
		t.Fatalf("A1 status = %d, want 200", rec.Code)
	}
	clock.Advance(3 * time.Second)
	if rec := performRequest(h, "192.0.2.2:1000"); rec.Code != http.StatusOK {
		t.Fatalf("B1 status = %d, want 200", rec.Code)
	}

	// At T=3s, map is full with active entries; new visitor C rejected with 429 and Retry-After=7 (10s - 3s).
	recC := performRequest(h, "192.0.2.3:1000")
	if recC.Code != http.StatusTooManyRequests {
		t.Fatalf("C status = %d, want 429", recC.Code)
	}
	if got := recC.Header().Get("Retry-After"); got != "7" {
		t.Fatalf("C Retry-After = %q, want %q", got, "7")
	}

	// Existing visitors A and B were not evicted and can still make requests.
	if rec := performRequest(h, "192.0.2.1:1000"); rec.Code != http.StatusOK {
		t.Fatalf("A2 status = %d, want 200", rec.Code)
	}
	if rec := performRequest(h, "192.0.2.2:1000"); rec.Code != http.StatusOK {
		t.Fatalf("B2 status = %d, want 200", rec.Code)
	}

	// At T=10s, A's bucket expires. A refreshes in-place (reset -> T=20s) without hitting cap,
	// leaving earliestReset momentarily stale at T=10s while B resets at T=13s.
	clock.Advance(7 * time.Second)
	if rec := performRequest(h, "192.0.2.1:1000"); rec.Code != http.StatusOK {
		t.Fatalf("A refresh status = %d, want 200", rec.Code)
	}

	// At T=11s, new visitor C triggers one sweep, recomputes earliestReset=T=13s (B),
	// still sees full active map, and gets 429 with Retry-After=2.
	clock.Advance(time.Second)
	recC2 := performRequest(h, "192.0.2.3:1000")
	if recC2.Code != http.StatusTooManyRequests {
		t.Fatalf("C2 status = %d, want 429", recC2.Code)
	}
	if got := recC2.Header().Get("Retry-After"); got != "2" {
		t.Fatalf("C2 Retry-After = %q, want %q", got, "2")
	}

	rl.mu.Lock()
	sweepBefore := rl.lastSweep
	rl.mu.Unlock()

	// At T=11.5s, now.Before(rl.earliestReset) is true; a second cap-exhausted request
	// must not advance rl.lastSweep.
	clock.Advance(500 * time.Millisecond)
	recD := performRequest(h, "192.0.2.4:1000")
	if recD.Code != http.StatusTooManyRequests {
		t.Fatalf("D status = %d, want 429", recD.Code)
	}
	rl.mu.Lock()
	sweepAfter := rl.lastSweep
	rl.mu.Unlock()
	if !sweepAfter.Equal(sweepBefore) {
		t.Fatalf("lastSweep advanced on cap-exhausted request before earliestReset: got %v, want %v", sweepAfter, sweepBefore)
	}

	// At T=13s, B's bucket has expired; new visitor C evicts B and succeeds with 200.
	clock.Advance(1500 * time.Millisecond)
	if rec := performRequest(h, "192.0.2.3:1000"); rec.Code != http.StatusOK {
		t.Fatalf("C3 after expiry status = %d, want 200", rec.Code)
	}
}

func TestRateLimitBypassWhenNonPositive(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name   string
		limit  int
		window time.Duration
	}{
		{name: "zero limit", limit: 0, window: time.Minute},
		{name: "negative limit", limit: -5, window: time.Minute},
		{name: "zero window", limit: 1, window: 0},
		{name: "negative window", limit: 1, window: -time.Second},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			h := RateLimit(tt.limit, tt.window)(okHandler())
			for i := 0; i < 5; i++ {
				if rec := performRequest(h, "192.0.2.9:1000"); rec.Code != http.StatusOK {
					t.Fatalf("request %d status = %d, want 200", i+1, rec.Code)
				}
			}
		})
	}
}

func TestRateLimitConcurrentRotatingIPs(t *testing.T) {
	t.Parallel()

	var ticks atomic.Int64
	base := time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC)
	rl := newRateLimiter(5, 200*time.Millisecond, rateLimitOptions{
		now: func() time.Time {
			return base.Add(time.Duration(ticks.Add(1)) * time.Millisecond)
		},
		maxVisitors:   16,
		sweepInterval: 50 * time.Millisecond,
	})
	h := rl.handler()(okHandler())

	const workers = 16
	const requestsPerWorker = 50
	var wg sync.WaitGroup
	wg.Add(workers)
	for w := 0; w < workers; w++ {
		go func(workerID int) {
			defer wg.Done()
			for i := 0; i < requestsPerWorker; i++ {
				ip := fmt.Sprintf("203.0.113.%d", (workerID*7+i)%32+1)
				rec := performRequest(h, "169.254.1.1:8080", ip)
				if rec.Code != http.StatusOK && rec.Code != http.StatusTooManyRequests {
					t.Errorf("unexpected status = %d", rec.Code)
					return
				}
			}
		}(w)
	}
	wg.Wait()

	rl.mu.Lock()
	visitorCount := len(rl.visitors)
	rl.mu.Unlock()
	if visitorCount > 16 {
		t.Fatalf("visitors = %d exceeded maxVisitors=16", visitorCount)
	}
}

func TestRateLimitPublicSignatureSmoke(t *testing.T) {
	t.Parallel()

	h := RateLimit(2, time.Minute)(okHandler())
	for i := 0; i < 2; i++ {
		if rec := performRequest(h, "10.0.0.1:8080", "198.51.100.42"); rec.Code != http.StatusOK {
			t.Fatalf("request %d status = %d, want 200", i+1, rec.Code)
		}
	}
	rec := performRequest(h, "10.0.0.1:8080", "198.51.100.42")
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("status = %d, want 429", rec.Code)
	}
	retryAfter, err := strconv.ParseInt(rec.Header().Get("Retry-After"), 10, 64)
	if err != nil || retryAfter < 1 {
		t.Fatalf("Retry-After = %q (err=%v), want integer >= 1", rec.Header().Get("Retry-After"), err)
	}
}

func assertProblemDetail(t *testing.T, rec *httptest.ResponseRecorder, wantStatus int, wantCode, wantTitle, wantDetail string) {
	t.Helper()

	if rec.Code != wantStatus {
		t.Fatalf("status = %d, want %d", rec.Code, wantStatus)
	}
	if got := rec.Header().Get("Content-Type"); got != "application/json; charset=utf-8" {
		t.Fatalf("Content-Type = %q, want %q", got, "application/json; charset=utf-8")
	}

	var raw map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &raw); err != nil {
		t.Fatalf("unmarshal ProblemDetail: %v", err)
	}
	if _, hasErrors := raw["errors"]; hasErrors {
		t.Fatalf("expected errors key to be omitted, got %v", raw)
	}
	wantFields := map[string]any{
		"type":       "about:blank",
		"title":      wantTitle,
		"status":     float64(wantStatus),
		"detail":     wantDetail,
		"error_code": wantCode,
	}
	if len(raw) != len(wantFields) {
		t.Fatalf("field count = %d, want %d (%v)", len(raw), len(wantFields), raw)
	}
	for k, want := range wantFields {
		if raw[k] != want {
			t.Fatalf("raw[%q] = %v, want %v", k, raw[k], want)
		}
	}
}

func TestRecoverPanic(t *testing.T) {
	t.Run("passes through 200 response unchanged", func(t *testing.T) {
		h := RecoverPanic(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte("healthy"))
		}))

		req := httptest.NewRequest(http.MethodGet, "/ok", nil)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want %d", rec.Code, http.StatusOK)
		}
		if rec.Body.String() != "healthy" {
			t.Fatalf("body = %q, want %q", rec.Body.String(), "healthy")
		}
	})

	t.Run("recovers panic, logs via slog, and returns generic 500 ProblemDetail", func(t *testing.T) {
		origLogger := slog.Default()
		t.Cleanup(func() { slog.SetDefault(origLogger) })

		var logBuf bytes.Buffer
		slog.SetDefault(slog.New(slog.NewJSONHandler(&logBuf, nil)))

		const panicSecret = "boom: secret internal database DSN"
		h := RecoverPanic(http.HandlerFunc(func(_ http.ResponseWriter, _ *http.Request) {
			panic(panicSecret)
		}))

		req := httptest.NewRequest(http.MethodPost, "/v1/panic?debug=1", nil)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)

		if strings.Contains(rec.Body.String(), panicSecret) {
			t.Fatalf("response body leaked panic string: %s", rec.Body.String())
		}
		assertProblemDetail(
			t,
			rec,
			http.StatusInternalServerError,
			"internal_error",
			"Internal Server Error",
			"The server encountered an unexpected error.",
		)

		var logEntry map[string]any
		if err := json.Unmarshal(logBuf.Bytes(), &logEntry); err != nil {
			t.Fatalf("unmarshal log entry: %v (raw=%q)", err, logBuf.String())
		}
		if logEntry["level"] != "ERROR" {
			t.Fatalf("log level = %v, want ERROR", logEntry["level"])
		}
		if logEntry["msg"] != "panic recovered" {
			t.Fatalf("log msg = %v, want %q", logEntry["msg"], "panic recovered")
		}
		if logEntry["error"] != panicSecret {
			t.Fatalf("log error = %v, want %q", logEntry["error"], panicSecret)
		}
		if logEntry["method"] != http.MethodPost {
			t.Fatalf("log method = %v, want %q", logEntry["method"], http.MethodPost)
		}
		if logEntry["uri"] != "/v1/panic?debug=1" {
			t.Fatalf("log uri = %v, want %q", logEntry["uri"], "/v1/panic?debug=1")
		}
	})
}

func TestLogRequest(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name       string
		method     string
		target     string
		handler    http.HandlerFunc
		wantStatus int
		wantBody   string
	}{
		{
			name:   "implicit 200 when body written without WriteHeader",
			method: http.MethodGet,
			target: "/v1/modules",
			handler: func(w http.ResponseWriter, _ *http.Request) {
				_, _ = w.Write([]byte(`{"ok":true}`))
			},
			wantStatus: http.StatusOK,
			wantBody:   `{"ok":true}`,
		},
		{
			name:   "explicit 201",
			method: http.MethodPost,
			target: "/v1/resources",
			handler: func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(http.StatusCreated)
				_, _ = w.Write([]byte("created"))
			},
			wantStatus: http.StatusCreated,
			wantBody:   "created",
		},
		{
			name:   "404 with query string",
			method: http.MethodGet,
			target: "/v1/resources/missing?language=es&limit=10",
			handler: func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(http.StatusNotFound)
				_, _ = w.Write([]byte("not found"))
			},
			wantStatus: http.StatusNotFound,
			wantBody:   "not found",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()

			var buf bytes.Buffer
			logger := slog.New(slog.NewJSONHandler(&buf, nil))
			h := LogRequest(logger)(tt.handler)

			req := httptest.NewRequest(tt.method, tt.target, nil)
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)

			if rec.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d", rec.Code, tt.wantStatus)
			}
			if rec.Body.String() != tt.wantBody {
				t.Fatalf("body = %q, want %q", rec.Body.String(), tt.wantBody)
			}

			var logEntry map[string]any
			if err := json.Unmarshal(buf.Bytes(), &logEntry); err != nil {
				t.Fatalf("unmarshal log line: %v (raw=%q)", err, buf.String())
			}
			if logEntry["msg"] != "request" {
				t.Fatalf("log msg = %v, want %q", logEntry["msg"], "request")
			}
			if logEntry["method"] != tt.method {
				t.Fatalf("log method = %v, want %q", logEntry["method"], tt.method)
			}
			if logEntry["uri"] != tt.target {
				t.Fatalf("log uri = %v, want %q", logEntry["uri"], tt.target)
			}
			if logEntry["status"] != float64(tt.wantStatus) {
				t.Fatalf("log status = %v, want %d", logEntry["status"], tt.wantStatus)
			}
			duration, ok := logEntry["duration_ms"].(float64)
			if !ok || duration < 0 {
				t.Fatalf("log duration_ms = %v (%T), want non-negative number", logEntry["duration_ms"], logEntry["duration_ms"])
			}
		})
	}
}

func TestEnableCORS(t *testing.T) {
	t.Parallel()

	allowedOrigins := []string{"http://localhost:5173"}
	corsHeaders := []string{
		"Access-Control-Allow-Origin",
		"Access-Control-Allow-Methods",
		"Access-Control-Allow-Headers",
		"Access-Control-Expose-Headers",
		"Vary",
	}

	tests := []struct {
		name            string
		method          string
		requestMethod   string
		origin          string
		wantStatus      int
		wantCORSHeaders bool
		wantNextCalled  bool
	}{
		{
			name:            "allowed origin GET sets CORS headers and calls next",
			method:          http.MethodGet,
			origin:          "http://localhost:5173",
			wantStatus:      http.StatusOK,
			wantCORSHeaders: true,
			wantNextCalled:  true,
		},
		{
			name:            "disallowed origin GET omits CORS headers and calls next",
			method:          http.MethodGet,
			origin:          "https://evil.example.com",
			wantStatus:      http.StatusOK,
			wantCORSHeaders: false,
			wantNextCalled:  true,
		},
		{
			name:            "missing Origin GET omits CORS headers and calls next",
			method:          http.MethodGet,
			origin:          "",
			wantStatus:      http.StatusOK,
			wantCORSHeaders: false,
			wantNextCalled:  true,
		},
		{
			name:            "OPTIONS preflight with allowed origin returns 204 with CORS headers and skips next",
			method:          http.MethodOptions,
			origin:          "http://localhost:5173",
			wantStatus:      http.StatusNoContent,
			wantCORSHeaders: true,
			wantNextCalled:  false,
		},
		{
			name:            "OPTIONS preflight with disallowed origin returns 204 without CORS headers and skips next",
			method:          http.MethodOptions,
			origin:          "https://evil.example.com",
			wantStatus:      http.StatusNoContent,
			wantCORSHeaders: false,
			wantNextCalled:  false,
		},
		{
			name:            "OPTIONS preflight for PATCH with allowed origin returns 204 with CORS headers and skips next",
			method:          http.MethodOptions,
			requestMethod:   http.MethodPatch,
			origin:          "http://localhost:5173",
			wantStatus:      http.StatusNoContent,
			wantCORSHeaders: true,
			wantNextCalled:  false,
		},
		{
			name:            "OPTIONS preflight for PATCH with disallowed origin returns 204 without CORS headers and skips next",
			method:          http.MethodOptions,
			requestMethod:   http.MethodPatch,
			origin:          "https://evil.example.com",
			wantStatus:      http.StatusNoContent,
			wantCORSHeaders: false,
			wantNextCalled:  false,
		},
		{
			name:            "exact origin match rejects prefix spoof",
			method:          http.MethodGet,
			origin:          "http://localhost:5173.evil.com",
			wantStatus:      http.StatusOK,
			wantCORSHeaders: false,
			wantNextCalled:  true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()

			nextCalled := false
			h := EnableCORS(allowedOrigins)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				nextCalled = true
				w.WriteHeader(http.StatusOK)
				_, _ = w.Write([]byte("ok"))
			}))

			req := httptest.NewRequest(tt.method, "/v1/modules", nil)
			if tt.origin != "" {
				req.Header.Set("Origin", tt.origin)
			}
			if tt.requestMethod != "" {
				req.Header.Set("Access-Control-Request-Method", tt.requestMethod)
			}
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)

			if rec.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d", rec.Code, tt.wantStatus)
			}
			if nextCalled != tt.wantNextCalled {
				t.Fatalf("nextCalled = %v, want %v", nextCalled, tt.wantNextCalled)
			}

			if tt.wantCORSHeaders {
				want := map[string]string{
					"Access-Control-Allow-Origin":   tt.origin,
					"Access-Control-Allow-Methods":  "GET, POST, PATCH, OPTIONS",
					"Access-Control-Allow-Headers":  "Accept, Content-Type, Authorization",
					"Access-Control-Expose-Headers": "WWW-Authenticate, Retry-After",
					"Vary":                          "Origin",
				}
				for header, wantVal := range want {
					if got := rec.Header().Get(header); got != wantVal {
						t.Fatalf("header %s = %q, want %q", header, got, wantVal)
					}
				}
			} else {
				for _, header := range corsHeaders {
					if got := rec.Header().Get(header); got != "" {
						t.Fatalf("expected header %s to be empty, got %q", header, got)
					}
				}
			}
		})
	}
}

func TestRateLimitByKey(t *testing.T) {
	t.Parallel()

	t.Run("isolates buckets by custom key across shared IP and shares across different IPs", func(t *testing.T) {
		t.Parallel()

		h := RateLimitByKey(2, time.Minute, func(r *http.Request) string {
			return r.Header.Get("X-User-ID")
		})(okHandler())

		send := func(ip, userID string) int {
			req := httptest.NewRequest(http.MethodGet, "/test", nil)
			req.RemoteAddr = ip + ":1234"
			if userID != "" {
				req.Header.Set("X-User-ID", userID)
			}
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)
			return rec.Code
		}

		// User A consumes 2 requests across two different IPs -> 3rd is rate-limited.
		if code := send("192.0.2.1", "user-a"); code != http.StatusOK {
			t.Fatalf("user-a req 1 status = %d, want 200", code)
		}
		if code := send("192.0.2.2", "user-a"); code != http.StatusOK {
			t.Fatalf("user-a req 2 status = %d, want 200", code)
		}
		if code := send("192.0.2.3", "user-a"); code != http.StatusTooManyRequests {
			t.Fatalf("user-a req 3 status = %d, want 429", code)
		}

		// User B behind same IP as user-a's first request has an independent bucket.
		if code := send("192.0.2.1", "user-b"); code != http.StatusOK {
			t.Fatalf("user-b req 1 status = %d, want 200", code)
		}
	})

	t.Run("falls back to client IP when keyFn returns empty string", func(t *testing.T) {
		t.Parallel()

		h := RateLimitByKey(1, time.Minute, func(r *http.Request) string {
			return r.Header.Get("X-User-ID")
		})(okHandler())

		send := func(ip, userID string) int {
			req := httptest.NewRequest(http.MethodGet, "/test", nil)
			req.RemoteAddr = ip + ":1234"
			if userID != "" {
				req.Header.Set("X-User-ID", userID)
			}
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)
			return rec.Code
		}

		if code := send("192.0.2.10", ""); code != http.StatusOK {
			t.Fatalf("anon ip1 req 1 status = %d, want 200", code)
		}
		if code := send("192.0.2.10", ""); code != http.StatusTooManyRequests {
			t.Fatalf("anon ip1 req 2 status = %d, want 429", code)
		}
		if code := send("192.0.2.11", ""); code != http.StatusOK {
			t.Fatalf("anon ip2 req 1 status = %d, want 200", code)
		}
	})

	t.Run("falls back to client IP when keyFn is nil", func(t *testing.T) {
		t.Parallel()

		h := RateLimitByKey(1, time.Minute, nil)(okHandler())
		if rec := performRequest(h, "192.0.2.20:1000"); rec.Code != http.StatusOK {
			t.Fatalf("req 1 status = %d, want 200", rec.Code)
		}
		if rec := performRequest(h, "192.0.2.20:1000"); rec.Code != http.StatusTooManyRequests {
			t.Fatalf("req 2 status = %d, want 429", rec.Code)
		}
	})

	t.Run("namespaces custom keys separately from fallback IP keys", func(t *testing.T) {
		t.Parallel()

		h := RateLimitByKey(1, time.Minute, func(r *http.Request) string {
			return r.Header.Get("X-Custom-Key")
		})(okHandler())

		// Fallback IP bucket for 192.0.2.30 consumes its quota.
		reqIP := httptest.NewRequest(http.MethodGet, "/test", nil)
		reqIP.RemoteAddr = "192.0.2.30:1000"
		recIP1 := httptest.NewRecorder()
		h.ServeHTTP(recIP1, reqIP)
		if recIP1.Code != http.StatusOK {
			t.Fatalf("ip fallback req 1 status = %d, want 200", recIP1.Code)
		}
		recIP2 := httptest.NewRecorder()
		h.ServeHTTP(recIP2, reqIP)
		if recIP2.Code != http.StatusTooManyRequests {
			t.Fatalf("ip fallback req 2 status = %d, want 429", recIP2.Code)
		}

		// Custom key literally equal to "192.0.2.30" gets an independent bucket.
		reqCustom := httptest.NewRequest(http.MethodGet, "/test", nil)
		reqCustom.RemoteAddr = "192.0.2.30:1000"
		reqCustom.Header.Set("X-Custom-Key", "192.0.2.30")
		recCustom := httptest.NewRecorder()
		h.ServeHTTP(recCustom, reqCustom)
		if recCustom.Code != http.StatusOK {
			t.Fatalf("custom key colliding with IP string status = %d, want 200", recCustom.Code)
		}
	})
}
