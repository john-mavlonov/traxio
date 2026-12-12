package postback

import (
	"context"
	"io"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"

	"traxio/internal/db"
)

type Service struct {
	store      *db.Store
	httpClient *http.Client
}

func NewService(store *db.Store) *Service {
	return &Service{
		store: store,
		httpClient: &http.Client{
			Timeout: 6 * time.Second,
		},
	}
}

func normalizeStatus(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "sale", "approved", "confirmed", "approve":
		return "sale"
	case "deposit", "dep", "ftd":
		return "deposit"
	case "reg", "registration", "signup":
		return "registration"
	case "rejected", "decline", "declined", "cancel", "cancelled":
		return "rejected"
	case "trash", "invalid", "spam":
		return "trash"
	default:
		return "lead"
	}
}

func (s *Service) HandleIncoming(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	subid := strings.TrimSpace(q.Get("subid"))
	if subid == "" {
		subid = strings.TrimSpace(q.Get("click_id"))
	}
	if subid == "" {
		http.Error(w, `{"error":"subid is required"}`, http.StatusBadRequest)
		return
	}

	status := normalizeStatus(q.Get("status"))
	tid := strings.TrimSpace(q.Get("tid"))
	currency := strings.ToUpper(strings.TrimSpace(q.Get("currency")))
	if currency == "" {
		currency = "USD"
	}

	payoutStr := strings.TrimSpace(q.Get("payout"))
	if payoutStr == "" {
		payoutStr = strings.TrimSpace(q.Get("revenue"))
	}
	payout, _ := strconv.ParseFloat(payoutStr, 64)

	ctx := r.Context()

	// Lookup click metadata from ClickHouse (campaign_id, offer_id)
	var campaignID, offerID string
	_ = s.store.CH.QueryRow(ctx, `
		SELECT campaign_id, offer_id FROM traxio.clicks WHERE click_id = ? LIMIT 1
	`, subid).Scan(&campaignID, &offerID)

	err := s.store.CH.Exec(ctx, `
		INSERT INTO traxio.conversions (click_id, tid, ts, campaign_id, offer_id, status, payout, currency)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?)
	`, subid, tid, time.Now().UTC(), campaignID, offerID, status, payout, currency)
	if err != nil {
		log.Printf("postback insert error: %v", err)
		http.Error(w, `{"error":"failed to store conversion"}`, http.StatusInternalServerError)
		return
	}

	// Increment daily offer cap counter in Redis for approved/lead conversions
	if offerID != "" && s.store.Redis != nil && (status == "lead" || status == "sale") {
		capKey := "traxio:cap:offer:" + offerID + ":" + time.Now().UTC().Format("2006-01-02")
		pipe := s.store.Redis.Pipeline()
		pipe.Incr(ctx, capKey)
		pipe.Expire(ctx, capKey, 48*time.Hour)
		_, _ = pipe.Exec(ctx)
	}

	// Log incoming postback in ClickHouse postback_logs
	_ = s.store.CH.Exec(ctx, `
		INSERT INTO traxio.postback_logs (id, ts, direction, click_id, campaign_id, status, payout, url, http_code, response_body)
		VALUES (?, ?, 'in', ?, ?, ?, ?, ?, 200, 'ok')
	`, uuid.NewString()[:12], time.Now().UTC(), subid, campaignID, status, payout, r.URL.String())

	// Optional outgoing S2S postback to Traffic Source
	if campaignID != "" {
		go s.fireOutgoingPostback(campaignID, subid, status, payout)
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(`{"ok":true,"status":"` + status + `"}`))
}

func (s *Service) fireOutgoingPostback(campaignID, subid, status string, payout float64) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var pbURL string
	err := s.store.PG.QueryRow(ctx, `
		SELECT ts.postback_url
		FROM campaigns c
		JOIN traffic_sources ts ON ts.id = c.source_id
		WHERE c.id = $1
	`, campaignID).Scan(&pbURL)
	if err != nil || !strings.HasPrefix(pbURL, "http") {
		return
	}

	finalURL := strings.NewReplacer(
		"{subid}", subid,
		"{status}", status,
		"{payout}", strconv.FormatFloat(payout, 'f', 2, 64),
	).Replace(pbURL)

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, finalURL, nil)
	if err != nil {
		return
	}
	resp, err := s.httpClient.Do(req)
	httpCode := 0
	respBody := ""
	if err != nil {
		log.Printf("outgoing postback failed (%s): %v", finalURL, err)
		respBody = err.Error()
	} else {
		httpCode = resp.StatusCode
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		respBody = string(b)
		_ = resp.Body.Close()
	}
	_ = s.store.CH.Exec(ctx, `
		INSERT INTO traxio.postback_logs (id, ts, direction, click_id, campaign_id, status, payout, url, http_code, response_body)
		VALUES (?, ?, 'out', ?, ?, ?, ?, ?, ?, ?)
	`, uuid.NewString()[:12], time.Now().UTC(), subid, campaignID, status, payout, finalURL, int32(httpCode), respBody)
}
