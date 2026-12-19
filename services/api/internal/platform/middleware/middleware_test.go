package middleware

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strconv"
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
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("status = %d, want %d", rec.Code, http.StatusTooManyRequests)
	}
	if got := rec.Header().Get("Content-Type"); got != "application/json; charset=utf-8" {
		t.Fatalf("Content-Type = %q, want %q", got, "application/json; charset=utf-8")
	}
	if got := rec.Header().Get("Retry-After"); got != "50" {
		t.Fatalf("Retry-After = %q, want %q", got, "50")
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
		"title":      "Too Many Requests",
		"status":     float64(http.StatusTooManyRequests),
		"detail":     "Request rate limit exceeded.",
		"error_code": "rate_limited",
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

	// At T=13s, B's bucket has expired; new visitor C evicts B and succeeds with 200.
	clock.Advance(2 * time.Second)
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
