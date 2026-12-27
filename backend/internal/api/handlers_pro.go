package api

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"traxio/internal/engine"
)

func (s *Server) recordAudit(ctx context.Context, r *http.Request, action, entity, details string) {
	ip := r.RemoteAddr
	if host, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
		ip = host
	}
	if xff := strings.TrimSpace(r.Header.Get("X-Forwarded-For")); xff != "" {
		ip = strings.TrimSpace(strings.Split(xff, ",")[0])
	}
	_, _ = s.store.PG.Exec(ctx, `
		INSERT INTO audit_logs (actor, action, entity, details, ip)
		VALUES ('admin', $1, $2, $3, $4)
	`, action, entity, details, ip)
}

/* ==================== PUBLIC SHORTENER (is.gd) & SECRET ADMIN PATH (#28) ==================== */
func (s *Server) handlePublicAdminCheck(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimRight(strings.TrimSpace(r.URL.Query().Get("path")), "/")
	if path == "" {
		path = "/"
	}
	var adminPath string
	_ = s.store.PG.QueryRow(r.Context(), `SELECT setting_value FROM system_settings WHERE setting_key='admin_path'`).Scan(&adminPath)
	adminPath = strings.TrimRight(strings.TrimSpace(adminPath), "/")
	if adminPath == "" {
		adminPath = "/admin"
	}
	isAdmin := strings.EqualFold(path, adminPath) || strings.HasPrefix(strings.ToLower(path), strings.ToLower(adminPath)+"/")
	writeJSON(w, http.StatusOK, map[string]any{
		"isAdminPath": isAdmin,
	})
}

func (s *Server) handlePublicShorten(w http.ResponseWriter, r *http.Request) {
	var body struct {
		URL string `json:"url"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Неверный формат запроса"})
		return
	}
	rawURL := strings.TrimSpace(body.URL)
	if !strings.HasPrefix(strings.ToLower(rawURL), "http://") && !strings.HasPrefix(strings.ToLower(rawURL), "https://") {
		rawURL = "https://" + rawURL
	}
	parsed, err := url.ParseRequestURI(rawURL)
	if err != nil || parsed.Host == "" || !strings.Contains(parsed.Host, ".") {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Введите корректный URL (например, https://example.com)"})
		return
	}

	apiURL := "https://is.gd/create.php?format=json&url=" + url.QueryEscape(rawURL)
	client := &http.Client{Timeout: 8 * time.Second}
	resp, err := client.Get(apiURL)
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "Сервис сокращения временно недоступен"})
		return
	}
	defer resp.Body.Close()
	data, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))

	var isgd struct {
		ShortURL     string `json:"shorturl"`
		ErrorMessage string `json:"errormessage"`
	}
	if err := json.Unmarshal(data, &isgd); err != nil || isgd.ShortURL == "" {
		msg := isgd.ErrorMessage
		if msg == "" {
			msg = "Не удалось сократить ссылку"
		}
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": msg})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"shortUrl": isgd.ShortURL, "originalUrl": rawURL})
}

/* ==================== HONEYPOT (#6) & JS FINGERPRINT (#2) ==================== */
func (s *Server) handleHoneypot(w http.ResponseWriter, r *http.Request) {
	ip := r.RemoteAddr
	if host, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
		ip = host
	}
	if xff := strings.TrimSpace(r.Header.Get("X-Forwarded-For")); xff != "" {
		ip = strings.TrimSpace(strings.Split(xff, ",")[0])
	}
	s.engine.BanIP(r.Context(), ip, "Honeypot trap triggered")
	w.WriteHeader(http.StatusOK)
}

func (s *Server) handleJSFingerprint(w http.ResponseWriter, r *http.Request) {
	if r.URL.Query().Get("wd") == "1" {
		ip := r.RemoteAddr
		if host, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
			ip = host
		}
		if xff := strings.TrimSpace(r.Header.Get("X-Forwarded-For")); xff != "" {
			ip = strings.TrimSpace(strings.Split(xff, ",")[0])
		}
		s.engine.BanIP(r.Context(), ip, "JS navigator.webdriver=true")
	}
	w.WriteHeader(http.StatusNoContent)
}

/* ==================== DOMAIN OWNERSHIP & SSL VERIFICATION (#14+) ==================== */
func (s *Server) handlePublicDomainVerify(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"traxio":     true,
		"instanceId": s.instanceID,
		"token":      r.URL.Query().Get("token"),
	})
}

func (s *Server) probeDomainEndpoint(scheme, dom, nonce string, timeout time.Duration) (bool, string, error) {
	client := &http.Client{
		Timeout: timeout,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			return http.ErrUseLastResponse
		},
		Transport: &http.Transport{
			TLSClientConfig: &tls.Config{ServerName: dom},
		},
	}
	u := fmt.Sprintf("%s://%s/api/public/domain-verify?token=%s", scheme, dom, url.QueryEscape(nonce))
	resp, err := client.Get(u)
	if err != nil {
		return false, "", err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return false, "", fmt.Errorf("HTTP %d (не этот сервер)", resp.StatusCode)
	}
	var payload struct {
		Traxio     bool   `json:"traxio"`
		InstanceID string `json:"instanceId"`
		Token      string `json:"token"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 4096)).Decode(&payload); err != nil {
		return false, "", fmt.Errorf("некорректный ответ (не TRAXIO)")
	}
	if !payload.Traxio || payload.InstanceID != s.instanceID || payload.Token != nonce {
		return false, "", fmt.Errorf("домен указывает на другой сервер")
	}

	expiry := ""
	if scheme == "https" && resp.TLS != nil && len(resp.TLS.PeerCertificates) > 0 {
		expiry = resp.TLS.PeerCertificates[0].NotAfter.Format("02.01.2006")
	}
	return true, expiry, nil
}

// verifyDomainParking checks DNS resolution AND verifies that HTTP or HTTPS actually reaches THIS TRAXIO instance.
func (s *Server) verifyDomainParking(dom string) (sslStatus string, status string, parked bool) {
	clean := strings.ToLower(strings.TrimSpace(dom))
	if clean == "localhost" || strings.HasPrefix(clean, "127.") {
		return "Локальный HTTP (без SSL)", "online", true
	}
	addrs, err := net.LookupHost(clean)
	if err != nil || len(addrs) == 0 {
		return "Ожидает DNS (A-запись не найдена)", "warning", false
	}

	nonce := uuid.NewString()
	// 1. Check HTTPS first (retry once on transient timeout/Cloudflare blip)
	for attempt := 0; attempt < 2; attempt++ {
		if ok, expiry, _ := s.probeDomainEndpoint("https", clean, nonce, 8*time.Second); ok {
			if expiry != "" {
				return "SSL Активен до " + expiry, "online", true
			}
			return "SSL Активен", "online", true
		}
		if attempt == 0 {
			time.Sleep(1500 * time.Millisecond)
		}
	}

	// 2. Check HTTP (proves DNS/Cloudflare points to THIS TRAXIO server, SSL not yet issued)
	if ok, _, _ := s.probeDomainEndpoint("http", clean, nonce, 6*time.Second); ok {
		return fmt.Sprintf("DNS OK (%s) · SSL не выдан", addrs[0]), "online", true
	}

	return fmt.Sprintf("Не припаркован (IP: %s)", addrs[0]), "error", false
}

func (s *Server) handleIssueDomainSSL(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	var dom string
	if err := s.store.PG.QueryRow(r.Context(), `SELECT domain FROM domains WHERE id=$1`, id).Scan(&dom); err != nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "Домен не найден"})
		return
	}

	if dom == "localhost" || strings.HasPrefix(dom, "127.") {
		writeJSON(w, http.StatusBadRequest, map[string]string{
			"error": "Для localhost выпуск SSL-сертификата невозможен",
		})
		return
	}

	sslStatus, status, parked := s.verifyDomainParking(dom)
	if !parked {
		_, _ = s.store.PG.Exec(r.Context(), `UPDATE domains SET ssl_status=$1 WHERE id=$2`, sslStatus, id)
		writeJSON(w, http.StatusBadRequest, map[string]any{
			"error":  fmt.Sprintf("Невозможно выдать SSL: домен %s не припаркован к этому серверу (%s). Направьте A-запись на IP вашего сервера.", dom, sslStatus),
			"ssl":    sslStatus,
			"status": status,
		})
		return
	}

	// Already has valid SSL on THIS server
	if strings.HasPrefix(sslStatus, "SSL Активен") {
		_, _ = s.store.PG.Exec(r.Context(), `UPDATE domains SET ssl_status=$1 WHERE id=$2`, sslStatus, id)
		writeJSON(w, http.StatusOK, map[string]any{
			"domain": dom,
			"ssl":    sslStatus,
			"status": "online",
		})
		return
	}

	// Trigger Caddy On-Demand TLS handshake & verify valid certificate + ownership
	nonce := uuid.NewString()
	ok, expiry, err := s.probeDomainEndpoint("https", dom, nonce, 18*time.Second)
	if !ok || err != nil {
		msg := "SSL не выдан (проверьте порты 80/443 и Caddy)"
		_, _ = s.store.PG.Exec(r.Context(), `UPDATE domains SET ssl_status=$1 WHERE id=$2`, msg, id)
		errDetail := msg
		if err != nil {
			errDetail = msg + ": " + err.Error()
		}
		writeJSON(w, http.StatusBadGateway, map[string]any{
			"error":  errDetail,
			"ssl":    msg,
			"status": "warning",
		})
		return
	}

	finalSSL := "SSL Активен"
	if expiry != "" {
		finalSSL += " до " + expiry
	}
	_, _ = s.store.PG.Exec(r.Context(), `UPDATE domains SET ssl_status=$1 WHERE id=$2`, finalSSL, id)
	s.recordAudit(r.Context(), r, "issue_ssl", dom, finalSSL)
	writeJSON(w, http.StatusOK, map[string]any{
		"domain": dom,
		"ssl":    finalSSL,
		"status": "online",
	})
}

/* ==================== BACKGROUND DOMAIN MONITOR (10 MIN DEFAULT, #14) ==================== */
func (s *Server) StartDomainMonitor(ctx context.Context) {
	go func() {
		// Wait 1 minute after boot before first background sweep
		select {
		case <-ctx.Done():
			return
		case <-time.After(1 * time.Minute):
		}
		for {
			s.runDomainMonitorSweep(ctx)
			intervalMin := 10
			var raw string
			if err := s.store.PG.QueryRow(ctx, `SELECT setting_value FROM system_settings WHERE setting_key='domain_check_interval_min'`).Scan(&raw); err == nil {
				if n, err := fmt.Sscanf(strings.TrimSpace(raw), "%d", &intervalMin); err != nil || n == 0 || intervalMin < 1 {
					intervalMin = 10
				}
			}
			select {
			case <-ctx.Done():
				return
			case <-time.After(time.Duration(intervalMin) * time.Minute):
			}
		}
	}()
}

func (s *Server) runDomainMonitorSweep(ctx context.Context) {
	rows, err := s.store.PG.Query(ctx, `SELECT id, domain, ssl_status FROM domains`)
	if err != nil {
		return
	}
	type domRow struct{ id, dom, prevSSL string }
	var list []domRow
	for rows.Next() {
		var dr domRow
		if err := rows.Scan(&dr.id, &dr.dom, &dr.prevSSL); err == nil {
			list = append(list, dr)
		}
	}
	rows.Close()

	for _, dr := range list {
		if dr.dom == "localhost" || strings.HasPrefix(dr.dom, "127.") {
			continue
		}
		sslStatus, _, _ := s.verifyDomainParking(dr.dom)
		// Hysteresis: if domain previously had an active SSL and just hit a transient network/CF hiccup,
		// wait briefly and confirm a second time before downgrading its status.
		if strings.HasPrefix(dr.prevSSL, "SSL Активен") && !strings.HasPrefix(sslStatus, "SSL Активен") {
			time.Sleep(3 * time.Second)
			retrySSL, _, _ := s.verifyDomainParking(dr.dom)
			if strings.HasPrefix(retrySSL, "SSL Активен") {
				sslStatus = retrySSL
			}
		}
		_, _ = s.store.PG.Exec(ctx, `UPDATE domains SET ssl_status=$1 WHERE id=$2`, sslStatus, dr.id)
	}
}

/* ==================== STREAMS DRAG & DROP REORDER (#10) ==================== */
func (s *Server) handleReorderStreams(w http.ResponseWriter, r *http.Request) {
	campID := chi.URLParam(r, "id")
	var body struct {
		StreamIDs []string `json:"streamIds"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	for idx, sid := range body.StreamIDs {
		_, _ = s.store.PG.Exec(r.Context(), `UPDATE streams SET position=$1, updated_at=now() WHERE id=$2 AND campaign_id=$3`, idx+1, sid, campID)
	}
	_ = s.engine.ReloadSnapshot(r.Context())
	s.recordAudit(r.Context(), r, "reorder_streams", campID, fmt.Sprintf("%d потоков", len(body.StreamIDs)))
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

/* ==================== CLICK SIMULATOR (#22) ==================== */
func (s *Server) handleSimulateClick(w http.ResponseWriter, r *http.Request) {
	campID := chi.URLParam(r, "id")
	var body struct {
		IP             string `json:"ip"`
		UserAgent      string `json:"userAgent"`
		Referer        string `json:"referer"`
		Language       string `json:"language"`
		SubID1         string `json:"subId1"`
		XRequestedWith string `json:"xRequestedWith"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}

	var alias, campStatus string
	if err := s.store.PG.QueryRow(r.Context(), `SELECT alias, status FROM campaigns WHERE id=$1`, campID).Scan(&alias, &campStatus); err != nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "Кампания не найдена"})
		return
	}
	if campStatus == "paused" || campStatus == "archived" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Кампания на паузе — клики по ней не обрабатываются"})
		return
	}
	camp, snap := s.engine.ResolveCampaign(alias, "", "")
	if camp == nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "Кампания не активна в движке"})
		return
	}

	fakeReq, _ := http.NewRequest(http.MethodGet, "/t/"+alias+"?sub_id_1="+url.QueryEscape(body.SubID1), nil)
	if body.IP != "" {
		fakeReq.Header.Set("X-Forwarded-For", body.IP)
	}
	if body.XRequestedWith != "" {
		fakeReq.Header.Set("X-Requested-With", body.XRequestedWith)
	}
	if body.UserAgent != "" {
		fakeReq.Header.Set("User-Agent", body.UserAgent)
	}
	if body.Referer != "" {
		fakeReq.Header.Set("Referer", body.Referer)
	}
	if body.Language != "" {
		fakeReq.Header.Set("Accept-Language", body.Language)
	}

	det := s.engine.Detector().Detect(fakeReq)
	if banned, reason := s.engine.IsIPBanned(r.Context(), det.IP); banned {
		det.IsBot = true
		det.RiskScore = 100
		det.BotReason = "IP в Honeypot бан-листе: " + reason
	}
	tzOffMin := s.engine.GetSystemTZOffsetMin(r.Context())

	type stepResult struct {
		StreamID   string `json:"streamId"`
		StreamName string `json:"streamName"`
		StreamType string `json:"streamType"`
		Matched    bool   `json:"matched"`
		Reason     string `json:"reason"`
	}

	steps := []stepResult{}
	var winner *stepResult
	for _, st := range camp.Streams {
		if !st.Active {
			steps = append(steps, stepResult{StreamID: st.ID, StreamName: st.Name, StreamType: st.Type, Matched: false, Reason: "Поток отключён"})
			continue
		}
		if st.Type == "regular" && st.Weight <= 0 {
			steps = append(steps, stepResult{StreamID: st.ID, StreamName: st.Name, StreamType: st.Type, Matched: false, Reason: "Вес потока 0%"})
			continue
		}
		ok, reason := engine.EvaluateStreamFilters(r.Context(), s.store.Redis, st, engine.EvalInput{
			Detected:         det,
			Query:            fakeReq.URL.Query(),
			Campaign:         camp,
			CampaignID:       camp.ID,
			StreamID:         st.ID,
			IsUniqueCampaign: true,
			IsUniqueStream:   true,
			IsUniqueGlobal:   true,
			GeoIndex:         s.engine.GeoIndex(),
			TZOffsetMin:      tzOffMin,
		})
		if ok && st.SchemaType == "landings_offers" && len(st.Offers) > 0 && snap != nil {
			avail := s.engine.FilterOffersByCap(r.Context(), st.Offers, snap)
			if len(avail) == 0 {
				ok = false
				reason = "Все офферы потока неактивны или достигли Daily Cap"
			}
		}
		sr := stepResult{StreamID: st.ID, StreamName: st.Name, StreamType: st.Type, Matched: ok, Reason: reason}
		steps = append(steps, sr)
		if ok && winner == nil {
			cp := sr
			winner = &cp
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"detected": det,
		"winner":   winner,
		"steps":    steps,
	})
}

/* ==================== POSTBACK LOGS (#19) & UPDATE COSTS (#20) ==================== */
func (s *Server) handleListPostbackLogs(w http.ResponseWriter, r *http.Request) {
	rows, err := s.store.CH.Query(r.Context(), `
		SELECT id, ts, direction, click_id, campaign_id, status, payout, url, http_code, response_body
		FROM traxio.postback_logs
		ORDER BY ts DESC
		LIMIT 100
	`)
	if err != nil {
		writeJSON(w, http.StatusOK, []any{})
		return
	}
	defer rows.Close()

	type pbRow struct {
		ID           string    `json:"id"`
		TS           time.Time `json:"ts"`
		Time         string    `json:"time"`
		Direction    string    `json:"direction"`
		ClickID      string    `json:"clickId"`
		CampaignID   string    `json:"campaignId"`
		Status       string    `json:"status"`
		Payout       float64   `json:"payout"`
		URL          string    `json:"url"`
		HTTPCode     int32     `json:"httpCode"`
		ResponseBody string    `json:"responseBody"`
	}
	sysLoc, _, _, _ := s.analytics.GetSystemTimezone(r.Context())
	out := []pbRow{}
	for rows.Next() {
		var row pbRow
		if err := rows.Scan(&row.ID, &row.TS, &row.Direction, &row.ClickID, &row.CampaignID, &row.Status, &row.Payout, &row.URL, &row.HTTPCode, &row.ResponseBody); err == nil {
			row.TS = row.TS.In(sysLoc)
			row.Time = row.TS.Format("02.01 15:04:05")
			out = append(out, row)
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) handleDeletePostbackLog(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(chi.URLParam(r, "id"))
	if id == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "missing postback id"})
		return
	}
	ctx := r.Context()
	var clickID, status string
	_ = s.store.CH.QueryRow(ctx, `SELECT click_id, status FROM traxio.postback_logs WHERE id = ? LIMIT 1`, id).Scan(&clickID, &status)

	if err := s.store.CH.Exec(ctx, `ALTER TABLE traxio.postback_logs DELETE WHERE id = ? SETTINGS mutations_sync = 1`, id); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Не удалось удалить постбэк: " + err.Error()})
		return
	}
	if clickID != "" {
		_ = s.store.CH.Exec(ctx, `ALTER TABLE traxio.conversions DELETE WHERE click_id = ? AND status = ? SETTINGS mutations_sync = 1`, clickID, status)
	}
	s.recordAudit(ctx, r, "delete_postback", id, fmt.Sprintf("click_id=%s status=%s", clickID, status))
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "deletedClickId": clickID})
}

func (s *Server) handleListConversions(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	statusFilter := strings.TrimSpace(q.Get("status"))
	search := strings.TrimSpace(q.Get("search"))
	limit, _ := strconv.Atoi(q.Get("limit"))
	if limit <= 0 || limit > 500 {
		limit = 200
	}

	loc, _, _, _ := s.analytics.GetSystemTimezone(r.Context())
	conds := []string{"1 = 1"}
	args := []any{}

	if fromStr := strings.TrimSpace(q.Get("from")); fromStr != "" {
		toStr := strings.TrimSpace(q.Get("to"))
		if toStr == "" {
			toStr = fromStr
		}
		fromT, toT := s.analytics.ParseDateBoundsForSystemTZ(r.Context(), fromStr, toStr)
		conds = append(conds, "cv.ts >= ? AND cv.ts <= ?")
		args = append(args, fromT, toT)
	}
	if statusFilter != "" && statusFilter != "all" {
		conds = append(conds, "cv.status = ?")
		args = append(args, statusFilter)
	}
	if search != "" {
		conds = append(conds, "(cv.click_id ILIKE ? OR cv.tid ILIKE ? OR cl.campaign_name ILIKE ? OR cl.offer_name ILIKE ? OR cl.sub_id_1 ILIKE ? OR cl.ip ILIKE ?)")
		pat := "%" + search + "%"
		args = append(args, pat, pat, pat, pat, pat, pat)
	}
	args = append(args, limit)

	rows, err := s.store.CH.Query(r.Context(), fmt.Sprintf(`
		SELECT
			cv.click_id,
			cv.tid,
			cv.ts,
			cv.status,
			cv.payout,
			cv.currency,
			ifNull(cl.campaign_name, '') AS campaign_name,
			ifNull(cl.offer_name, '') AS offer_name,
			ifNull(cl.sub_id_1, '') AS sub_id_1,
			ifNull(cl.country, '') AS country,
			ifNull(cl.ip, '') AS ip
		FROM traxio.conversions FINAL AS cv
		LEFT JOIN (
			SELECT click_id, any(campaign_name) AS campaign_name, any(offer_name) AS offer_name,
			       any(sub_id_1) AS sub_id_1, any(country) AS country, any(ip) AS ip
			FROM traxio.clicks
			GROUP BY click_id
		) AS cl ON cv.click_id = cl.click_id
		WHERE %s
		ORDER BY cv.ts DESC
		LIMIT ?
	`, strings.Join(conds, " AND ")), args...)
	if err != nil {
		writeJSON(w, http.StatusOK, []any{})
		return
	}
	defer rows.Close()

	type convItem struct {
		ClickID  string    `json:"clickId"`
		TID      string    `json:"tid"`
		TS       time.Time `json:"ts"`
		Time     string    `json:"time"`
		Status   string    `json:"status"`
		Payout   float64   `json:"payout"`
		Currency string    `json:"currency"`
		Campaign string    `json:"campaign"`
		Offer    string    `json:"offer"`
		SubID1   string    `json:"subId1"`
		Country  string    `json:"country"`
		IP       string    `json:"ip"`
	}
	out := []convItem{}
	for rows.Next() {
		var it convItem
		if err := rows.Scan(&it.ClickID, &it.TID, &it.TS, &it.Status, &it.Payout, &it.Currency, &it.Campaign, &it.Offer, &it.SubID1, &it.Country, &it.IP); err == nil {
			if loc != nil {
				it.Time = it.TS.In(loc).Format("02.01 15:04:05")
			} else {
				it.Time = it.TS.Format("02.01 15:04:05")
			}
			out = append(out, it)
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) handleUpdateConversion(w http.ResponseWriter, r *http.Request) {
	clickID := strings.TrimSpace(chi.URLParam(r, "clickId"))
	if clickID == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "clickId required"})
		return
	}
	var body struct {
		TID    string  `json:"tid"`
		Status string  `json:"status"`
		Payout float64 `json:"payout"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	st := strings.ToLower(strings.TrimSpace(body.Status))
	switch st {
	case "lead", "sale", "deposit", "registration", "rejected", "trash":
	default:
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid status"})
		return
	}
	tid := strings.TrimSpace(body.TID)
	var campaignID, offerID, currency string
	var origTS time.Time
	_ = s.store.CH.QueryRow(r.Context(), `
		SELECT campaign_id, offer_id, currency, ts
		FROM traxio.conversions FINAL
		WHERE click_id = ? AND tid = ?
		LIMIT 1
	`, clickID, tid).Scan(&campaignID, &offerID, &currency, &origTS)
	if currency == "" {
		currency = "USD"
	}
	if origTS.IsZero() {
		origTS = time.Now().UTC()
	}

	// DELETE + INSERT because status is part of ORDER BY (click_id, tid, status) in ClickHouse
	if err := s.store.CH.Exec(r.Context(), `
		ALTER TABLE traxio.conversions
		DELETE WHERE click_id = ? AND tid = ?
		SETTINGS mutations_sync = 1
	`, clickID, tid); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	if err := s.store.CH.Exec(r.Context(), `
		INSERT INTO traxio.conversions (click_id, tid, ts, campaign_id, offer_id, status, payout, currency)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?)
	`, clickID, tid, origTS, campaignID, offerID, st, body.Payout, currency); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	s.recordAudit(r.Context(), r, "update_conversion", clickID, fmt.Sprintf("Статус=%s, Выплата=%.2f", st, body.Payout))
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleDeleteConversion(w http.ResponseWriter, r *http.Request) {
	clickID := strings.TrimSpace(chi.URLParam(r, "clickId"))
	if clickID == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "clickId required"})
		return
	}
	tid := strings.TrimSpace(r.URL.Query().Get("tid"))
	err := s.store.CH.Exec(r.Context(), `
		ALTER TABLE traxio.conversions DELETE WHERE click_id = ? AND tid = ? SETTINGS mutations_sync = 1
	`, clickID, tid)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	s.recordAudit(r.Context(), r, "delete_conversion", clickID, "Удалена конверсия")
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleUpdateCosts(w http.ResponseWriter, r *http.Request) {
	var body struct {
		CampaignID string  `json:"campaignId"`
		From       string  `json:"from"`
		To         string  `json:"to"`
		TotalCost  float64 `json:"totalCost"`
		SubID1     string  `json:"subId1"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.CampaignID == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Выберите кампанию и сумму расхода"})
		return
	}
	from, err1 := time.Parse("2006-01-02", body.From)
	to, err2 := time.Parse("2006-01-02", body.To)
	if err1 != nil || err2 != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Неверный диапазон дат"})
		return
	}
	to = to.Add(23*time.Hour + 59*time.Minute + 59*time.Second)

	where := "campaign_id = ? AND ts >= ? AND ts <= ?"
	args := []any{body.CampaignID, from, to}
	if strings.TrimSpace(body.SubID1) != "" {
		where += " AND sub_id_1 = ?"
		args = append(args, strings.TrimSpace(body.SubID1))
	}

	var clickCount uint64
	_ = s.store.CH.QueryRow(r.Context(), "SELECT count() FROM traxio.clicks WHERE "+where, args...).Scan(&clickCount)
	if clickCount == 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "За указанный период нет кликов для распределения расхода"})
		return
	}
	cpc := body.TotalCost / float64(clickCount)
	mutArgs := append([]any{cpc}, args...)
	if err := s.store.CH.Exec(r.Context(), "ALTER TABLE traxio.clicks UPDATE cost = ? WHERE "+where, mutArgs...); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	s.recordAudit(r.Context(), r, "update_costs", body.CampaignID, fmt.Sprintf("$%.2f на %d кликов", body.TotalCost, clickCount))
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "clicks": clickCount, "cpc": cpc})
}

/* ==================== BOTDB STATUS, REFRESH & CUSTOM RULES (#3+) ==================== */
func (s *Server) LoadCustomBotDBFromPG(ctx context.Context) {
	var uas, ips string
	_ = s.store.PG.QueryRow(ctx, `SELECT setting_value FROM system_settings WHERE setting_key='custom_bot_uas'`).Scan(&uas)
	_ = s.store.PG.QueryRow(ctx, `SELECT setting_value FROM system_settings WHERE setting_key='custom_bot_ips'`).Scan(&ips)
	s.engine.Detector().BotDB.SetCustomRules(uas, ips)
}

func (s *Server) handleBotDBStatus(w http.ResponseWriter, r *http.Request) {
	tor, crawlers, cUA, cIP, updated := s.engine.Detector().BotDB.FullStats()
	writeJSON(w, http.StatusOK, map[string]any{
		"torNodes":        tor,
		"crawlerPatterns": crawlers,
		"customUAs":       cUA,
		"customIPs":       cIP,
		"updatedAt":       updated,
	})
}

func (s *Server) handleBotDBRefresh(w http.ResponseWriter, r *http.Request) {
	_ = s.engine.Detector().BotDB.Refresh(r.Context())
	tor, crawlers, cUA, cIP, updated := s.engine.Detector().BotDB.FullStats()
	s.recordAudit(r.Context(), r, "refresh_botdb", "BotDB", fmt.Sprintf("Tor: %d, Crawler UA: %d", tor, crawlers))
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":              true,
		"torNodes":        tor,
		"crawlerPatterns": crawlers,
		"customUAs":       cUA,
		"customIPs":       cIP,
		"updatedAt":       updated,
	})
}

/* ==================== GOOGLE PLAY DEVICE MODELS DB ==================== */
func (s *Server) handleDeviceDBStatus(w http.ResponseWriter, r *http.Request) {
	db := s.engine.Detector().DeviceDB
	if db == nil {
		writeJSON(w, http.StatusOK, map[string]any{"count": 0, "ready": false, "updatedAt": ""})
		return
	}
	count, updated := db.Status()
	updStr := ""
	if !updated.IsZero() {
		updStr = updated.Format("2006-01-02 15:04 UTC")
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"count":     count,
		"ready":     count > 0,
		"updatedAt": updStr,
	})
}

func (s *Server) handleDeviceDBRefresh(w http.ResponseWriter, r *http.Request) {
	db := s.engine.Detector().DeviceDB
	if db == nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "DeviceDB не инициализирована"})
		return
	}
	count, err := db.Refresh(r.Context())
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "Не удалось обновить базу моделей: " + err.Error()})
		return
	}
	_, updated := db.Status()
	s.recordAudit(r.Context(), r, "refresh_devicedb", "DeviceDB", fmt.Sprintf("Google Play моделей: %d", count))
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":        true,
		"count":     count,
		"ready":     count > 0,
		"updatedAt": updated.Format("2006-01-02 15:04 UTC"),
	})
}

func (s *Server) handleGetBotDBRules(w http.ResponseWriter, r *http.Request) {
	var uas, ips string
	_ = s.store.PG.QueryRow(r.Context(), `SELECT setting_value FROM system_settings WHERE setting_key='custom_bot_uas'`).Scan(&uas)
	_ = s.store.PG.QueryRow(r.Context(), `SELECT setting_value FROM system_settings WHERE setting_key='custom_bot_ips'`).Scan(&ips)
	tor, crawlers, cUA, cIP, updated := s.engine.Detector().BotDB.FullStats()
	writeJSON(w, http.StatusOK, map[string]any{
		"customUAsRaw":    uas,
		"customIPsRaw":    ips,
		"torNodes":        tor,
		"crawlerPatterns": crawlers,
		"customUAs":       cUA,
		"customIPs":       cIP,
		"updatedAt":       updated,
	})
}

func (s *Server) handleSaveBotDBRules(w http.ResponseWriter, r *http.Request) {
	var body struct {
		CustomUAsRaw string `json:"customUAsRaw"`
		CustomIPsRaw string `json:"customIPsRaw"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	for k, v := range map[string]string{
		"custom_bot_uas": body.CustomUAsRaw,
		"custom_bot_ips": body.CustomIPsRaw,
	} {
		_, _ = s.store.PG.Exec(r.Context(), `
			INSERT INTO system_settings (setting_key, setting_value, updated_at)
			VALUES ($1, $2, now())
			ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_at = now()
		`, k, v)
	}
	s.engine.Detector().BotDB.SetCustomRules(body.CustomUAsRaw, body.CustomIPsRaw)
	tor, crawlers, cUA, cIP, updated := s.engine.Detector().BotDB.FullStats()
	s.recordAudit(r.Context(), r, "save_botdb_rules", "BotDB", fmt.Sprintf("UA правил: %d, IP/CIDR: %d", cUA, cIP))
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":              true,
		"torNodes":        tor,
		"crawlerPatterns": crawlers,
		"customUAs":       cUA,
		"customIPs":       cIP,
		"updatedAt":       updated,
	})
}

func (s *Server) handleQuickAddBotDB(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Kind  string `json:"kind"` // "ua" | "ip"
		Value string `json:"value"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || strings.TrimSpace(body.Value) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Укажите значение для добавления"})
		return
	}
	val := strings.TrimSpace(body.Value)
	key := "custom_bot_uas"
	if body.Kind == "ip" {
		key = "custom_bot_ips"
	}

	var existing string
	_ = s.store.PG.QueryRow(r.Context(), `SELECT setting_value FROM system_settings WHERE setting_key=$1`, key).Scan(&existing)

	lines := []string{}
	exists := false
	for _, line := range strings.Split(existing, "\n") {
		t := strings.TrimSpace(line)
		if t == "" {
			continue
		}
		if strings.EqualFold(t, val) {
			exists = true
		}
		lines = append(lines, t)
	}
	if !exists {
		lines = append(lines, val)
	}
	updatedRaw := strings.Join(lines, "\n")

	_, _ = s.store.PG.Exec(r.Context(), `
		INSERT INTO system_settings (setting_key, setting_value, updated_at)
		VALUES ($1, $2, now())
		ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_at = now()
	`, key, updatedRaw)

	s.LoadCustomBotDBFromPG(r.Context())
	s.recordAudit(r.Context(), r, "quick_add_bot", body.Kind, val)
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "alreadyExists": exists})
}

func (s *Server) handleCheckBotDB(w http.ResponseWriter, r *http.Request) {
	ip := strings.TrimSpace(r.URL.Query().Get("ip"))
	ua := strings.TrimSpace(r.URL.Query().Get("ua"))
	ipBanned := false
	uaBanned := false
	if botDB := s.engine.Detector().BotDB; botDB != nil {
		if ip != "" {
			ipBanned = botDB.MatchCustomIP(ip)
		}
		if ua != "" {
			uaBanned, _ = botDB.MatchCustomUA(ua)
		}
	}
	writeJSON(w, http.StatusOK, map[string]bool{
		"ip": ipBanned,
		"ua": uaBanned,
	})
}

func (s *Server) handleQuickRemoveBotDB(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Kind  string `json:"kind"` // "ua" | "ip"
		Value string `json:"value"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || strings.TrimSpace(body.Value) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Укажите значение для удаления"})
		return
	}
	val := strings.TrimSpace(body.Value)
	key := "custom_bot_uas"
	if body.Kind == "ip" {
		key = "custom_bot_ips"
	}

	var existing string
	_ = s.store.PG.QueryRow(r.Context(), `SELECT setting_value FROM system_settings WHERE setting_key=$1`, key).Scan(&existing)

	lines := []string{}
	for _, line := range strings.Split(existing, "\n") {
		t := strings.TrimSpace(line)
		if t == "" || strings.EqualFold(t, val) {
			continue
		}
		lines = append(lines, t)
	}
	updatedRaw := strings.Join(lines, "\n")
	_, _ = s.store.PG.Exec(r.Context(), `
		INSERT INTO system_settings (setting_key, setting_value, updated_at)
		VALUES ($1, $2, now())
		ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_at = now()
	`, key, updatedRaw)

	s.LoadCustomBotDBFromPG(r.Context())
	s.recordAudit(r.Context(), r, "quick_remove_bot", body.Kind, val)
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "kind": body.Kind, "value": val})
}

func (s *Server) handleListLiveDictionaries(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	queryDistinct := func(col string) []string {
		rows, err := s.store.CH.Query(ctx, fmt.Sprintf(`
			SELECT %s FROM traxio.clicks
			WHERE %s != '' AND %s != '__unknown__'
			GROUP BY %s
			ORDER BY count() DESC
			LIMIT 250
		`, col, col, col, col))
		if err != nil {
			return []string{}
		}
		defer rows.Close()
		out := []string{}
		for rows.Next() {
			var v string
			if err := rows.Scan(&v); err == nil && strings.TrimSpace(v) != "" {
				out = append(out, v)
			}
		}
		return out
	}

	writeJSON(w, http.StatusOK, map[string][]string{
		"region":       queryDistinct("region"),
		"city":         queryDistinct("city"),
		"device_model": queryDistinct("device_model"),
		"isp":          queryDistinct("isp"),
		"operator":     queryDistinct("mobile_operator"),
	})
}

func (s *Server) handleSearchGeoDictionaries(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	kind := strings.ToLower(strings.TrimSpace(q.Get("type")))
	if kind != "region" {
		kind = "city"
	}
	query := strings.TrimSpace(q.Get("q"))
	country := strings.TrimSpace(q.Get("country"))
	limit, _ := strconv.Atoi(q.Get("limit"))
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	geo := s.engine.GeoIndex()
	if geo == nil || !geo.IsReady() {
		writeJSON(w, http.StatusOK, map[string]any{
			"ready": false,
			"items": []engine.GeoOption{},
		})
		return
	}
	items := geo.Search(kind, query, country, limit)
	writeJSON(w, http.StatusOK, map[string]any{
		"ready": true,
		"items": items,
	})
}

func (s *Server) handleSearchDeviceDictionaries(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	query := strings.TrimSpace(q.Get("q"))
	limit, _ := strconv.Atoi(q.Get("limit"))
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	db := s.engine.Detector().DeviceDB
	if db == nil || db.Count() == 0 {
		writeJSON(w, http.StatusOK, map[string]any{
			"ready": false,
			"items": []engine.DeviceOption{},
		})
		return
	}
	items := db.Search(query, limit)
	writeJSON(w, http.StatusOK, map[string]any{
		"ready": true,
		"items": items,
	})
}

/* ==================== 2FA TOTP & AUDIT LOGS (#27) ==================== */
func (s *Server) handle2FAStatus(w http.ResponseWriter, r *http.Request) {
	var enabled bool
	var login string
	_ = s.store.PG.QueryRow(r.Context(), `SELECT login, totp_enabled FROM users WHERE role='admin' LIMIT 1`).Scan(&login, &enabled)
	writeJSON(w, http.StatusOK, map[string]any{"enabled": enabled, "login": login})
}

func (s *Server) handle2FASetup(w http.ResponseWriter, r *http.Request) {
	secret := generateTOTPSecret()
	var login string
	_ = s.store.PG.QueryRow(r.Context(), `UPDATE users SET totp_secret=$1 WHERE role='admin' RETURNING login`, secret).Scan(&login)
	otpauth := fmt.Sprintf("otpauth://totp/TRAXIO:%s?secret=%s&issuer=TRAXIO", url.QueryEscape(login), secret)
	writeJSON(w, http.StatusOK, map[string]any{"secret": secret, "otpauthUrl": otpauth})
}

func (s *Server) handle2FAEnable(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Code string `json:"code"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	var secret string
	_ = s.store.PG.QueryRow(r.Context(), `SELECT totp_secret FROM users WHERE role='admin' LIMIT 1`).Scan(&secret)
	if !verifyTOTP(secret, body.Code) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Неверный 6-значный код из приложения"})
		return
	}
	_, _ = s.store.PG.Exec(r.Context(), `UPDATE users SET totp_enabled=TRUE WHERE role='admin'`)
	s.recordAudit(r.Context(), r, "enable_2fa", "security", "2FA TOTP включена")
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handle2FADisable(w http.ResponseWriter, r *http.Request) {
	_, _ = s.store.PG.Exec(r.Context(), `UPDATE users SET totp_enabled=FALSE, totp_secret='' WHERE role='admin'`)
	s.recordAudit(r.Context(), r, "disable_2fa", "security", "2FA TOTP отключена")
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleListAuditLogs(w http.ResponseWriter, r *http.Request) {
	rows, err := s.store.PG.Query(r.Context(), `
		SELECT id, actor, action, entity, details, ip, created_at
		FROM audit_logs ORDER BY created_at DESC LIMIT 60
	`)
	if err != nil {
		writeJSON(w, http.StatusOK, []any{})
		return
	}
	defer rows.Close()
	type row struct {
		ID      string    `json:"id"`
		Actor   string    `json:"actor"`
		Action  string    `json:"action"`
		Entity  string    `json:"entity"`
		Details string    `json:"details"`
		IP      string    `json:"ip"`
		TS      time.Time `json:"ts"`
		Time    string    `json:"time"`
	}
	out := []row{}
	for rows.Next() {
		var item row
		if err := rows.Scan(&item.ID, &item.Actor, &item.Action, &item.Entity, &item.Details, &item.IP, &item.TS); err == nil {
			item.Time = item.TS.Format("02.01 15:04:05")
			out = append(out, item)
		}
	}
	writeJSON(w, http.StatusOK, out)
}
