package postback

import (
	"context"
	"encoding/json"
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

func extractParams(r *http.Request) map[string]string {
	out := map[string]string{}
	for k, vals := range r.URL.Query() {
		if len(vals) > 0 {
			out[strings.ToLower(strings.TrimSpace(k))] = strings.TrimSpace(vals[0])
		}
	}
	if r.Method == http.MethodPost && r.Body != nil {
		ct := strings.ToLower(r.Header.Get("Content-Type"))
		if strings.Contains(ct, "application/json") {
			var m map[string]any
			if err := json.NewDecoder(io.LimitReader(r.Body, 32768)).Decode(&m); err == nil {
				for k, v := range m {
					key := strings.ToLower(strings.TrimSpace(k))
					switch val := v.(type) {
					case string:
						if strings.TrimSpace(val) != "" {
							out[key] = strings.TrimSpace(val)
						}
					case float64:
						out[key] = strconv.FormatFloat(val, 'f', -1, 64)
					}
				}
			}
		} else {
			if err := r.ParseForm(); err == nil {
				for k, vals := range r.PostForm {
					if len(vals) > 0 && strings.TrimSpace(vals[0]) != "" {
						out[strings.ToLower(strings.TrimSpace(k))] = strings.TrimSpace(vals[0])
					}
				}
			}
		}
	}
	return out
}

func firstParam(m map[string]string, keys ...string) string {
	for _, k := range keys {
		if v := strings.TrimSpace(m[k]); v != "" {
			return v
		}
	}
	return ""
}

func (s *Service) HandleIncoming(w http.ResponseWriter, r *http.Request) {
	params := extractParams(r)
	subid := firstParam(params, "subid", "click_id", "cid", "clickid")
	if subid == "" {
		http.Error(w, `{"error":"subid is required"}`, http.StatusBadRequest)
		return
	}

	status := normalizeStatus(firstParam(params, "status", "action", "goal"))
	tid := firstParam(params, "tid", "transaction_id", "txid", "lead_id")
	currency := strings.ToUpper(firstParam(params, "currency", "curr"))
	if currency == "" {
		currency = "USD"
	}

	payoutStr := firstParam(params, "payout", "sum", "revenue", "amount")
	payout, _ := strconv.ParseFloat(payoutStr, 64)

	ctx := r.Context()

	// Lookup click metadata from ClickHouse (campaign_id, offer_id, sub_ids)
	var campaignID, offerID, s1, s2, s3, s4, s5 string
	_ = s.store.CH.QueryRow(ctx, `
		SELECT campaign_id, offer_id, sub_id_1, sub_id_2, sub_id_3, sub_id_4, sub_id_5
		FROM traxio.clicks WHERE click_id = ? LIMIT 1
	`, subid).Scan(&campaignID, &offerID, &s1, &s2, &s3, &s4, &s5)

	// Deduplication: if (click_id, tid) already exists, DELETE + INSERT instead of UPDATE
	// (because status is part of ORDER BY (click_id, tid, status) in ReplacingMergeTree!)
	var existingCount uint64
	if tid != "" {
		_ = s.store.CH.QueryRow(ctx, `
			SELECT count() FROM traxio.conversions FINAL WHERE click_id = ? AND tid = ?
		`, subid, tid).Scan(&existingCount)
	}

	now := time.Now().UTC()
	var err error
	if existingCount > 0 {
		if delErr := s.store.CH.Exec(ctx, `
			ALTER TABLE traxio.conversions
			DELETE WHERE click_id = ? AND tid = ?
			SETTINGS mutations_sync = 1
		`, subid, tid); delErr != nil {
			log.Printf("postback dedup delete error: %v", delErr)
		}
	}
	err = s.store.CH.Exec(ctx, `
		INSERT INTO traxio.conversions (click_id, tid, ts, campaign_id, offer_id, status, payout, currency)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?)
	`, subid, tid, now, campaignID, offerID, status, payout, currency)
	if err != nil {
		log.Printf("postback store error: %v", err)
		http.Error(w, `{"error":"failed to store conversion"}`, http.StatusInternalServerError)
		return
	}

	// Increment daily offer cap counter in Redis for new lead/sale/deposit conversions
	if existingCount == 0 && offerID != "" && s.store.Redis != nil && (status == "lead" || status == "sale" || status == "deposit") {
		capKey := "traxio:cap:offer:" + offerID + ":" + now.Format("2006-01-02")
		pipe := s.store.Redis.Pipeline()
		pipe.Incr(ctx, capKey)
		pipe.Expire(ctx, capKey, 48*time.Hour)
		_, _ = pipe.Exec(ctx)
	}

	// Log incoming postback in ClickHouse postback_logs
	respLabel := "ok"
	if existingCount > 0 {
		respLabel = "updated (dedup)"
	}
	_ = s.store.CH.Exec(ctx, `
		INSERT INTO traxio.postback_logs (id, ts, direction, click_id, campaign_id, status, payout, url, http_code, response_body)
		VALUES (?, ?, 'in', ?, ?, ?, ?, ?, 200, ?)
	`, uuid.NewString()[:12], now, subid, campaignID, status, payout, r.URL.String(), respLabel)

	// Optional outgoing S2S postback to Traffic Source (skip rejected/trash)
	if campaignID != "" && status != "rejected" && status != "trash" {
		go s.fireOutgoingPostback(campaignID, subid, tid, status, currency, payout, s1, s2, s3, s4, s5)
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(`{"ok":true,"status":"` + status + `"}`))
}

func (s *Service) fireOutgoingPostback(campaignID, subid, tid, status, currency string, payout float64, s1, s2, s3, s4, s5 string) {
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
		"{click_id}", subid,
		"{tid}", tid,
		"{status}", status,
		"{payout}", strconv.FormatFloat(payout, 'f', 2, 64),
		"{currency}", currency,
		"{sub_id_1}", s1,
		"{sub_id_2}", s2,
		"{sub_id_3}", s3,
		"{sub_id_4}", s4,
		"{sub_id_5}", s5,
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
