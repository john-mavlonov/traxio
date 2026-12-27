package api

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"traxio/internal/models"
)

var aliasCleaner = regexp.MustCompile(`[^a-zA-Z0-9_-]+`)

func sanitizeAlias(raw string) string {
	clean := strings.Trim(aliasCleaner.ReplaceAllString(strings.ToLower(strings.TrimSpace(raw)), "-"), "-_")
	if clean == "" {
		return uuid.NewString()[:6]
	}
	return clean
}

func (s *Server) handleListCampaigns(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	rows, err := s.store.PG.Query(ctx, `
		SELECT id, name, COALESCE(group_name, 'Общие'), alias, token, domain_name, source_name, cost_model, cost_value, status, COALESCE(smart_ch_redirect, FALSE), COALESCE(parameters_json, '[]'::jsonb)
		FROM campaigns ORDER BY created_at DESC`)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	defer rows.Close()

	list := []models.Campaign{}
	byID := map[string]int{}
	for rows.Next() {
		var c models.Campaign
		var paramsRaw []byte
		if err := rows.Scan(&c.ID, &c.Name, &c.GroupName, &c.Alias, &c.Token, &c.Domain, &c.Source, &c.CostModel, &c.CostValue, &c.Status, &c.SmartCHRedirect, &paramsRaw); err == nil {
			_ = json.Unmarshal(paramsRaw, &c.Parameters)
			if c.Parameters == nil {
				c.Parameters = []models.CampaignParameter{}
			}
			c.Streams = []models.Stream{}
			byID[c.ID] = len(list)
			list = append(list, c)
		}
	}

	// Attach streams
	stRows, err := s.store.PG.Query(ctx, `
		SELECT id, campaign_id, position, name, stream_type, active, weight, schema_type, action_type, redirect_url,
		       landings_json, offers_json, filter_relation, filters_json, comment
		FROM streams ORDER BY position ASC`)
	if err == nil {
		defer stRows.Close()
		for stRows.Next() {
			var st models.Stream
			var lpRaw, ofRaw, fltRaw []byte
			if err := stRows.Scan(
				&st.ID, &st.CampaignID, &st.Position, &st.Name, &st.Type, &st.Active, &st.Weight,
				&st.SchemaType, &st.ActionType, &st.RedirectURL,
				&lpRaw, &ofRaw, &st.FilterRelation, &fltRaw, &st.Comment,
			); err == nil {
				_ = json.Unmarshal(lpRaw, &st.Landings)
				_ = json.Unmarshal(ofRaw, &st.Offers)
				_ = json.Unmarshal(fltRaw, &st.Filters)
				if st.Landings == nil {
					st.Landings = []models.StreamLandingItem{}
				}
				if st.Offers == nil {
					st.Offers = []models.StreamOfferItem{}
				}
				if st.Filters == nil {
					st.Filters = []models.StreamFilter{}
				}
				if idx, ok := byID[st.CampaignID]; ok {
					list[idx].Streams = append(list[idx].Streams, st)
				}
			}
		}
	}

	// Optional date-range filter (from / to in YYYY-MM-DD, converted via configured system timezone)
	fromStr := strings.TrimSpace(r.URL.Query().Get("from"))
	toStr := strings.TrimSpace(r.URL.Query().Get("to"))
	hasDateFilter := fromStr != "" || toStr != ""
	var fromTS, toTS time.Time
	if hasDateFilter {
		fromTS, toTS = s.analytics.ParseDateBoundsForSystemTZ(ctx, fromStr, toStr)
	}

	// Enrich campaigns with ClickHouse click stats
	chClickQuery := `
		SELECT campaign_id, count(), countIf(is_unique_campaign = 1), countIf(is_bot = 1), sum(cost)
		FROM traxio.clicks
		GROUP BY campaign_id`
	chClickArgs := []any{}
	if hasDateFilter {
		chClickQuery = `
		SELECT campaign_id, count(), countIf(is_unique_campaign = 1), countIf(is_bot = 1), sum(cost)
		FROM traxio.clicks
		WHERE ts >= ? AND ts <= ?
		GROUP BY campaign_id`
		chClickArgs = []any{fromTS, toTS}
	}
	chRows, err := s.store.CH.Query(ctx, chClickQuery, chClickArgs...)
	if err == nil {
		defer chRows.Close()
		for chRows.Next() {
			var cid string
			var clicks, uniq, bots uint64
			var cost float64
			if err := chRows.Scan(&cid, &clicks, &uniq, &bots, &cost); err == nil {
				if idx, ok := byID[cid]; ok {
					list[idx].Clicks = clicks
					list[idx].UniqueClicks = uniq
					list[idx].BotsCount = bots
					if clicks > 0 {
						list[idx].BotsPercent = (float64(bots) / float64(clicks)) * 100
					}
					list[idx].Cost = cost
				}
			}
		}
	}

	// Enrich campaigns with ClickHouse conversions
	cvQuery := `
		SELECT campaign_id, count(), sumIf(payout, status IN ('sale', 'approved', 'confirmed', 'deposit'))
		FROM traxio.conversions
		GROUP BY campaign_id`
	cvArgs := []any{}
	if hasDateFilter {
		cvQuery = `
		SELECT campaign_id, count(), sumIf(payout, status IN ('sale', 'approved', 'confirmed', 'deposit'))
		FROM traxio.conversions
		WHERE ts >= ? AND ts <= ?
		GROUP BY campaign_id`
		cvArgs = []any{fromTS, toTS}
	}
	cvRows, err := s.store.CH.Query(ctx, cvQuery, cvArgs...)
	if err == nil {
		defer cvRows.Close()
		for cvRows.Next() {
			var cid string
			var convs uint64
			var rev float64
			if err := cvRows.Scan(&cid, &convs, &rev); err == nil {
				if idx, ok := byID[cid]; ok {
					list[idx].Leads = convs
					list[idx].Revenue = rev
					if list[idx].Clicks > 0 {
						list[idx].CR = (float64(convs) / float64(list[idx].Clicks)) * 100
					}
					list[idx].Profit = rev - list[idx].Cost
					if list[idx].Cost > 0 {
						list[idx].ROI = (list[idx].Profit / list[idx].Cost) * 100
					}
				}
			}
		}
	}

	// Enrich individual streams with ClickHouse click & conversion stats
	type streamStat struct {
		clicks uint64
		uniq   uint64
		cost   float64
		leads  uint64
		rev    float64
	}
	stStats := map[string]*streamStat{}
	stClickQuery := `
		SELECT stream_id, count(), countIf(is_unique_stream = 1), sum(cost)
		FROM traxio.clicks
		WHERE stream_id != ''
		GROUP BY stream_id`
	stClickArgs := []any{}
	if hasDateFilter {
		stClickQuery = `
		SELECT stream_id, count(), countIf(is_unique_stream = 1), sum(cost)
		FROM traxio.clicks
		WHERE stream_id != '' AND ts >= ? AND ts <= ?
		GROUP BY stream_id`
		stClickArgs = []any{fromTS, toTS}
	}
	stClickRows, err := s.store.CH.Query(ctx, stClickQuery, stClickArgs...)
	if err == nil {
		defer stClickRows.Close()
		for stClickRows.Next() {
			var sid string
			var clicks, uniq uint64
			var cost float64
			if err := stClickRows.Scan(&sid, &clicks, &uniq, &cost); err == nil {
				stStats[sid] = &streamStat{clicks: clicks, uniq: uniq, cost: cost}
			}
		}
	}
	stConvQuery := `
		SELECT c.stream_id, count(), sumIf(v.payout, v.status IN ('sale', 'approved', 'confirmed', 'deposit'))
		FROM traxio.conversions v
		INNER JOIN traxio.clicks c ON c.click_id = v.click_id
		WHERE c.stream_id != ''
		GROUP BY c.stream_id`
	stConvArgs := []any{}
	if hasDateFilter {
		stConvQuery = `
		SELECT c.stream_id, count(), sumIf(v.payout, v.status IN ('sale', 'approved', 'confirmed', 'deposit'))
		FROM traxio.conversions v
		INNER JOIN traxio.clicks c ON c.click_id = v.click_id
		WHERE c.stream_id != '' AND c.ts >= ? AND c.ts <= ?
		GROUP BY c.stream_id`
		stConvArgs = []any{fromTS, toTS}
	}
	stConvRows, err := s.store.CH.Query(ctx, stConvQuery, stConvArgs...)
	if err == nil {
		defer stConvRows.Close()
		for stConvRows.Next() {
			var sid string
			var leads uint64
			var rev float64
			if err := stConvRows.Scan(&sid, &leads, &rev); err == nil {
				if stStats[sid] == nil {
					stStats[sid] = &streamStat{}
				}
				stStats[sid].leads = leads
				stStats[sid].rev = rev
			}
		}
	}
	for i := range list {
		for j := range list[i].Streams {
			sid := list[i].Streams[j].ID
			if st, ok := stStats[sid]; ok {
				list[i].Streams[j].Clicks = st.clicks
				list[i].Streams[j].UniqueClicks = st.uniq
				list[i].Streams[j].Leads = st.leads
				if st.cost > 0 {
					list[i].Streams[j].ROI = ((st.rev - st.cost) / st.cost) * 100
				}
			}
		}
	}

	writeJSON(w, http.StatusOK, list)
}

func (s *Server) handleCreateCampaign(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name      string  `json:"name"`
		GroupName string  `json:"groupName"`
		Alias     string  `json:"alias"`
		Domain    string  `json:"domain"`
		Source    string  `json:"source"`
		CostModel string  `json:"costModel"`
		CostValue float64 `json:"costValue"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	if strings.TrimSpace(body.Name) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "name required"})
		return
	}
	body.Alias = sanitizeAlias(body.Alias)
	if strings.TrimSpace(body.GroupName) == "" {
		body.GroupName = "Общие"
	}
	if body.CostModel == "" {
		body.CostModel = "cpc"
	}

	var id, token string
	err := s.store.PG.QueryRow(r.Context(), `
		INSERT INTO campaigns (name, group_name, alias, domain_name, source_name, cost_model, cost_value)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING id, token
	`, body.Name, strings.TrimSpace(body.GroupName), body.Alias, body.Domain, body.Source, body.CostModel, body.CostValue).Scan(&id, &token)
	if err != nil {
		if strings.Contains(err.Error(), "duplicate key") {
			writeJSON(w, http.StatusConflict, map[string]string{"error": "Кампания с таким алиасом уже существует"})
			return
		}
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	_ = s.engine.ReloadSnapshot(r.Context())
	writeJSON(w, http.StatusCreated, models.Campaign{
		ID: id, Name: body.Name, GroupName: strings.TrimSpace(body.GroupName), Alias: body.Alias, Token: token,
		Domain: body.Domain, Source: body.Source, CostModel: body.CostModel, CostValue: body.CostValue,
		Status: "active", Streams: []models.Stream{},
	})
}

func (s *Server) handleUpdateCampaign(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	var body struct {
		Name       string                     `json:"name"`
		GroupName  string                     `json:"groupName"`
		Alias      string                     `json:"alias"`
		Domain     string                     `json:"domain"`
		Source     string                     `json:"source"`
		CostModel       string                     `json:"costModel"`
		CostValue       float64                    `json:"costValue"`
		Status          string                     `json:"status"`
		SmartCHRedirect bool                       `json:"smartChRedirect"`
		Parameters      []models.CampaignParameter `json:"parameters"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	body.Alias = sanitizeAlias(body.Alias)
	if strings.TrimSpace(body.GroupName) == "" {
		body.GroupName = "Общие"
	}
	if body.CostModel == "" {
		body.CostModel = "cpc"
	}
	if body.Status == "" {
		body.Status = "active"
	}
	if body.Parameters == nil {
		body.Parameters = []models.CampaignParameter{}
	}
	paramsJSON, _ := json.Marshal(body.Parameters)
	_, err := s.store.PG.Exec(r.Context(), `
		UPDATE campaigns SET name=$1, group_name=$2, alias=$3, domain_name=$4, source_name=$5, cost_model=$6, cost_value=$7, status=$8, smart_ch_redirect=$9, parameters_json=$10, updated_at=now()
		WHERE id=$11`, body.Name, strings.TrimSpace(body.GroupName), body.Alias, body.Domain, body.Source, body.CostModel, body.CostValue, body.Status, body.SmartCHRedirect, paramsJSON, id)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	_ = s.engine.ReloadSnapshot(r.Context())
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "alias": body.Alias})
}

func (s *Server) handleDeleteCampaign(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	_, err := s.store.PG.Exec(r.Context(), `DELETE FROM campaigns WHERE id=$1`, id)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	_ = s.engine.ReloadSnapshot(r.Context())
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleCreateStream(w http.ResponseWriter, r *http.Request) {
	campID := chi.URLParam(r, "id")
	var st models.Stream
	if err := json.NewDecoder(r.Body).Decode(&st); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	if st.Type == "" {
		st.Type = "regular"
	}
	if st.SchemaType == "" {
		st.SchemaType = "landings_offers"
	}
	if st.ActionType == "" {
		st.ActionType = "redirect_302"
	}
	if st.FilterRelation == "" {
		st.FilterRelation = "AND"
	}
	lpJSON, _ := json.Marshal(st.Landings)
	ofJSON, _ := json.Marshal(st.Offers)
	fltJSON, _ := json.Marshal(st.Filters)

	err := s.store.PG.QueryRow(r.Context(), `
		INSERT INTO streams (campaign_id, position, name, stream_type, active, weight, schema_type, action_type, redirect_url, landings_json, offers_json, filter_relation, filters_json, comment)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
		RETURNING id
	`, campID, st.Position, st.Name, st.Type, st.Active, st.Weight, st.SchemaType, st.ActionType, st.RedirectURL, lpJSON, ofJSON, st.FilterRelation, fltJSON, st.Comment).Scan(&st.ID)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	st.CampaignID = campID
	_ = s.engine.ReloadSnapshot(r.Context())
	writeJSON(w, http.StatusCreated, st)
}

func (s *Server) ensureStreamHistoryTable(ctx context.Context) {
	_, _ = s.store.PG.Exec(ctx, `
		CREATE TABLE IF NOT EXISTS stream_history (
			id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
			stream_id UUID NOT NULL,
			actor TEXT NOT NULL DEFAULT 'admin',
			summary TEXT NOT NULL DEFAULT '',
			snapshot_json JSONB NOT NULL,
			created_at TIMESTAMPTZ NOT NULL DEFAULT now()
		)`)
	_, _ = s.store.PG.Exec(ctx, `
		CREATE INDEX IF NOT EXISTS idx_stream_history_stream_id
		ON stream_history (stream_id, created_at DESC)`)
}

func (s *Server) handleUpdateStream(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	var st models.Stream
	if err := json.NewDecoder(r.Body).Decode(&st); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	lpJSON, _ := json.Marshal(st.Landings)
	ofJSON, _ := json.Marshal(st.Offers)
	fltJSON, _ := json.Marshal(st.Filters)

	// Snapshot previous stream state into stream_history before applying update
	var prev models.Stream
	var prevLP, prevOF, prevFlt []byte
	if err := s.store.PG.QueryRow(r.Context(), `
		SELECT id, campaign_id, position, name, stream_type, active, weight,
		       schema_type, action_type, COALESCE(redirect_url, ''),
		       COALESCE(landings_json, '[]'::jsonb), COALESCE(offers_json, '[]'::jsonb),
		       filter_relation, COALESCE(filters_json, '[]'::jsonb), COALESCE(comment, '')
		FROM streams WHERE id=$1
	`, id).Scan(
		&prev.ID, &prev.CampaignID, &prev.Position, &prev.Name, &prev.Type, &prev.Active, &prev.Weight,
		&prev.SchemaType, &prev.ActionType, &prev.RedirectURL,
		&prevLP, &prevOF, &prev.FilterRelation, &prevFlt, &prev.Comment,
	); err == nil {
		_ = json.Unmarshal(prevLP, &prev.Landings)
		_ = json.Unmarshal(prevOF, &prev.Offers)
		_ = json.Unmarshal(prevFlt, &prev.Filters)

		changes := []string{}
		if prev.Name != st.Name {
			changes = append(changes, fmt.Sprintf("Название (%s → %s)", prev.Name, st.Name))
		}
		if prev.Type != st.Type {
			changes = append(changes, fmt.Sprintf("Тип (%s → %s)", prev.Type, st.Type))
		}
		if prev.Active != st.Active {
			if st.Active {
				changes = append(changes, "Включён")
			} else {
				changes = append(changes, "Выключен")
			}
		}
		if prev.Weight != st.Weight {
			changes = append(changes, fmt.Sprintf("Вес (%d%% → %d%%)", prev.Weight, st.Weight))
		}
		if prev.SchemaType != st.SchemaType || prev.ActionType != st.ActionType {
			changes = append(changes, fmt.Sprintf("Схема/Действие (%s → %s)", prev.ActionType, st.ActionType))
		}
		if string(prevFlt) != string(fltJSON) {
			changes = append(changes, fmt.Sprintf("Фильтры (%d → %d)", len(prev.Filters), len(st.Filters)))
		}
		if string(prevOF) != string(ofJSON) {
			changes = append(changes, fmt.Sprintf("Офферы (%d → %d)", len(prev.Offers), len(st.Offers)))
		}
		if string(prevLP) != string(lpJSON) {
			changes = append(changes, fmt.Sprintf("Лендинги (%d → %d)", len(prev.Landings), len(st.Landings)))
		}
		if prev.RedirectURL != st.RedirectURL {
			changes = append(changes, "URL / HTML")
		}
		if len(changes) > 0 {
			s.ensureStreamHistoryTable(r.Context())
			snapBytes, _ := json.Marshal(prev)
			summary := strings.Join(changes, " · ")
			_, _ = s.store.PG.Exec(r.Context(), `
				INSERT INTO stream_history (stream_id, actor, summary, snapshot_json)
				VALUES ($1, 'admin', $2, $3::jsonb)
			`, id, summary, string(snapBytes))
			_, _ = s.store.PG.Exec(r.Context(), `
				DELETE FROM stream_history
				WHERE stream_id=$1 AND id NOT IN (
					SELECT id FROM stream_history WHERE stream_id=$1 ORDER BY created_at DESC LIMIT 30
				)
			`, id)
			s.recordAudit(r.Context(), r, "update_stream", st.Name, summary)
		}
	}

	_, err := s.store.PG.Exec(r.Context(), `
		UPDATE streams
		SET position=$1, name=$2, stream_type=$3, active=$4, weight=$5,
		    schema_type=$6, action_type=$7, redirect_url=$8,
		    landings_json=$9, offers_json=$10, filter_relation=$11, filters_json=$12, comment=$13, updated_at=now()
		WHERE id=$14
	`, st.Position, st.Name, st.Type, st.Active, st.Weight,
		st.SchemaType, st.ActionType, st.RedirectURL,
		lpJSON, ofJSON, st.FilterRelation, fltJSON, st.Comment, id)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	_ = s.engine.ReloadSnapshot(r.Context())
	writeJSON(w, http.StatusOK, st)
}

func (s *Server) handleListStreamHistory(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	s.ensureStreamHistoryTable(r.Context())
	rows, err := s.store.PG.Query(r.Context(), `
		SELECT id, actor, summary, snapshot_json, created_at
		FROM stream_history
		WHERE stream_id=$1
		ORDER BY created_at DESC
		LIMIT 25
	`, id)
	if err != nil {
		writeJSON(w, http.StatusOK, []any{})
		return
	}
	defer rows.Close()

	type historyItem struct {
		ID        string        `json:"id"`
		Actor     string        `json:"actor"`
		Summary   string        `json:"summary"`
		CreatedAt string        `json:"createdAt"`
		Snapshot  models.Stream `json:"snapshot"`
	}
	sysLoc, _, _, _ := s.analytics.GetSystemTimezone(r.Context())
	out := []historyItem{}
	for rows.Next() {
		var it historyItem
		var raw []byte
		var ts time.Time
		if err := rows.Scan(&it.ID, &it.Actor, &it.Summary, &raw, &ts); err == nil {
			_ = json.Unmarshal(raw, &it.Snapshot)
			if sysLoc != nil {
				it.CreatedAt = ts.In(sysLoc).Format("02.01.2006 15:04:05")
			} else {
				it.CreatedAt = ts.UTC().Format("02.01.2006 15:04:05")
			}
			out = append(out, it)
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) handleDeleteStream(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	_, err := s.store.PG.Exec(r.Context(), `DELETE FROM streams WHERE id=$1`, id)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	_ = s.engine.ReloadSnapshot(r.Context())
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleCloneStream(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	var newID string
	err := s.store.PG.QueryRow(r.Context(), `
		INSERT INTO streams (campaign_id, position, name, stream_type, active, weight, schema_type, action_type, redirect_url, landings_json, offers_json, filter_relation, filters_json, comment)
		SELECT campaign_id, position + 1, name || ' (копия)', stream_type, active, weight, schema_type, action_type, redirect_url, landings_json, offers_json, filter_relation, filters_json, comment
		FROM streams WHERE id = $1
		RETURNING id
	`, id).Scan(&newID)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	_ = s.engine.ReloadSnapshot(r.Context())
	writeJSON(w, http.StatusCreated, map[string]string{"id": newID})
}

/* ==================== CUSTOM FILTER DICTIONARIES + AUTO-HARVEST ==================== */
func (s *Server) handleListCustomDictionaries(w http.ResponseWriter, r *http.Request) {
	rows, err := s.store.PG.Query(r.Context(), `SELECT id, filter_key, label, value FROM custom_filter_options ORDER BY created_at ASC`)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	defer rows.Close()
	out := []models.CustomFilterOption{}
	seen := map[string]bool{}
	for rows.Next() {
		var item models.CustomFilterOption
		if err := rows.Scan(&item.ID, &item.FilterKey, &item.Label, &item.Value); err == nil {
			out = append(out, item)
			seen[item.FilterKey+":"+strings.ToLower(item.Value)] = true
		}
	}

	// Auto-harvest real ISPs, Mobile Operators, and Cities observed in ClickHouse traffic
	harvest := []struct {
		filterKey string
		col       string
	}{
		{"isp", "isp"},
		{"operator", "mobile_operator"},
		{"city", "city"},
	}
	for _, h := range harvest {
		chRows, err := s.store.CH.Query(r.Context(),
			`SELECT DISTINCT `+h.col+` FROM traxio.clicks WHERE `+h.col+` != '' AND `+h.col+` != '__unknown__' LIMIT 250`)
		if err != nil {
			continue
		}
		for chRows.Next() {
			var v string
			if err := chRows.Scan(&v); err == nil && strings.TrimSpace(v) != "" {
				k := h.filterKey + ":" + strings.ToLower(v)
				if !seen[k] {
					seen[k] = true
					out = append(out, models.CustomFilterOption{
						ID:        "auto-" + h.filterKey + "-" + v,
						FilterKey: h.filterKey,
						Label:     v,
						Value:     v,
					})
				}
			}
		}
		_ = chRows.Close()
	}

	writeJSON(w, http.StatusOK, out)
}

func (s *Server) handleAddCustomDictionaryOption(w http.ResponseWriter, r *http.Request) {
	key := chi.URLParam(r, "key")
	var body struct {
		Label string `json:"label"`
		Value string `json:"value"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	if strings.TrimSpace(body.Label) == "" || strings.TrimSpace(body.Value) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Укажите название и значение"})
		return
	}
	var id string
	err := s.store.PG.QueryRow(r.Context(), `
		INSERT INTO custom_filter_options (filter_key, label, value)
		VALUES ($1, $2, $3)
		ON CONFLICT (filter_key, value) DO UPDATE SET label = EXCLUDED.label
		RETURNING id
	`, key, strings.TrimSpace(body.Label), strings.TrimSpace(body.Value)).Scan(&id)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusCreated, models.CustomFilterOption{
		ID: id, FilterKey: key, Label: body.Label, Value: body.Value,
	})
}

/* ==================== LANDINGS (WITH ZIP UPLOAD) ==================== */
type entityStatAgg struct {
	clicks   uint64
	unique   uint64
	bots     uint64
	lpClicks uint64
	leads    uint64
	cost     float64
	revenue  float64
}

func (s *Server) loadEntityStats(ctx context.Context, groupCol, fromStr, toStr string) map[string]entityStatAgg {
	out := make(map[string]entityStatAgg)
	cond := fmt.Sprintf("c.%s != ''", groupCol)
	args := []any{}
	if fromStr != "" || toStr != "" {
		fromT, toT := s.analytics.ParseDateBoundsForSystemTZ(ctx, fromStr, toStr)
		cond += " AND c.ts >= ? AND c.ts <= ?"
		args = append(args, fromT, toT)
	}
	rows, err := s.store.CH.Query(ctx, fmt.Sprintf(`
		SELECT
			c.%s AS k,
			count() AS clicks,
			countIf(c.is_unique_campaign = 1) AS uniq,
			countIf(c.is_bot = 1) AS bots,
			countIf(c.lp_clicked = 1) AS lp_clicks,
			sum(c.cost) AS cost,
			toUInt64(sum(ifNull(cv.conv_cnt, 0))) AS leads,
			sum(ifNull(cv.rev_conf, 0)) AS rev
		FROM traxio.clicks AS c
		LEFT JOIN (
			SELECT
				click_id,
				countIf(status IN ('lead','sale','approved','confirmed','deposit')) AS conv_cnt,
				sumIf(payout, status IN ('sale','approved','confirmed','deposit')) AS rev_conf
			FROM traxio.conversions
			GROUP BY click_id
		) AS cv ON c.click_id = cv.click_id
		WHERE %s
		GROUP BY k
	`, groupCol, cond), args...)
	if err != nil {
		return out
	}
	defer rows.Close()
	for rows.Next() {
		var k string
		var a entityStatAgg
		if err := rows.Scan(&k, &a.clicks, &a.unique, &a.bots, &a.lpClicks, &a.cost, &a.leads, &a.revenue); err == nil {
			out[k] = a
		}
	}
	return out
}

func (s *Server) handleListLandings(w http.ResponseWriter, r *http.Request) {
	fromStr := strings.TrimSpace(r.URL.Query().Get("from"))
	toStr := strings.TrimSpace(r.URL.Query().Get("to"))
	statsByID := s.loadEntityStats(r.Context(), "landing_id", fromStr, toStr)

	rows, err := s.store.PG.Query(r.Context(), `SELECT id, name, landing_type, group_name, url, storage_path, size_bytes, updated_at FROM landings ORDER BY created_at DESC`)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	defer rows.Close()
	out := []models.Landing{}
	for rows.Next() {
		var l models.Landing
		if err := rows.Scan(&l.ID, &l.Name, &l.Type, &l.Group, &l.URL, &l.StoragePath, &l.SizeBytes, &l.UpdatedAt); err == nil {
			if st, ok := statsByID[l.ID]; ok {
				l.Clicks = st.clicks
				l.UniqueClicks = st.unique
				l.BotsCount = st.bots
				l.LPClicks = st.lpClicks
				l.Leads = st.leads
				l.Cost = st.cost
				l.Revenue = st.revenue
				l.Profit = st.revenue - st.cost
				if st.clicks > 0 {
					l.BotsPercent = (float64(st.bots) / float64(st.clicks)) * 100
					l.LPCTR = (float64(st.lpClicks) / float64(st.clicks)) * 100
					l.CR = (float64(st.leads) / float64(st.clicks)) * 100
				}
				if st.cost > 0 {
					l.ROI = (l.Profit / st.cost) * 100
				}
			}
			out = append(out, l)
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) handleCreateLanding(w http.ResponseWriter, r *http.Request) {
	id := uuid.NewString()
	ct := r.Header.Get("Content-Type")

	if strings.HasPrefix(ct, "multipart/form-data") {
		if err := r.ParseMultipartForm(64 << 20); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "file too large"})
			return
		}
		name := r.FormValue("name")
		group := r.FormValue("group")
		ltype := r.FormValue("type")
		if ltype == "" {
			ltype = "Локальный ZIP"
		}
		if group == "" {
			group = "Общие"
		}

		file, _, err := r.FormFile("file")
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "zip file required"})
			return
		}
		defer file.Close()

		tmpZip := filepath.Join(os.TempDir(), "traxio_lp_"+id+".zip")
		dst, err := os.Create(tmpZip)
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
			return
		}
		_, _ = io.Copy(dst, file)
		_ = dst.Close()
		defer os.Remove(tmpZip)

		storagePath, sizeBytes, err := s.landings.ExtractZip(id, tmpZip)
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}

		_, err = s.store.PG.Exec(r.Context(), `
			INSERT INTO landings (id, name, landing_type, group_name, storage_path, size_bytes)
			VALUES ($1, $2, $3, $4, $5, $6)
		`, id, name, ltype, group, storagePath, sizeBytes)
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
			return
		}
		_ = s.engine.ReloadSnapshot(r.Context())
		writeJSON(w, http.StatusCreated, map[string]any{"id": id, "name": name, "sizeBytes": sizeBytes})
		return
	}

	var body struct {
		Name  string `json:"name"`
		Type  string `json:"type"`
		Group string `json:"group"`
		URL   string `json:"url"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	_, err := s.store.PG.Exec(r.Context(), `
		INSERT INTO landings (id, name, landing_type, group_name, url)
		VALUES ($1, $2, $3, $4, $5)
	`, id, body.Name, body.Type, body.Group, body.URL)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	_ = s.engine.ReloadSnapshot(r.Context())
	writeJSON(w, http.StatusCreated, map[string]string{"id": id})
}

func (s *Server) handleUpdateLanding(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	ct := r.Header.Get("Content-Type")

	if strings.HasPrefix(ct, "multipart/form-data") {
		if err := r.ParseMultipartForm(64 << 20); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Файл слишком большой"})
			return
		}
		name := strings.TrimSpace(r.FormValue("name"))
		group := strings.TrimSpace(r.FormValue("group"))
		ltype := strings.TrimSpace(r.FormValue("type"))
		urlVal := strings.TrimSpace(r.FormValue("url"))
		if name == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Название лендинга обязательно"})
			return
		}
		if group == "" {
			group = "Общие"
		}
		if ltype == "" {
			ltype = "Локальный ZIP"
		}

		file, _, err := r.FormFile("file")
		if err == nil {
			defer file.Close()
			tmpZip := filepath.Join(os.TempDir(), "traxio_lp_"+id+".zip")
			dst, err := os.Create(tmpZip)
			if err != nil {
				writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
				return
			}
			_, _ = io.Copy(dst, file)
			_ = dst.Close()
			defer os.Remove(tmpZip)

			storagePath, sizeBytes, err := s.landings.ExtractZip(id, tmpZip)
			if err != nil {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
				return
			}
			_, err = s.store.PG.Exec(r.Context(), `
				UPDATE landings SET name=$1, landing_type=$2, group_name=$3, url=$4, storage_path=$5, size_bytes=$6, updated_at=now()
				WHERE id=$7
			`, name, ltype, group, urlVal, storagePath, sizeBytes, id)
			if err != nil {
				writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
				return
			}
		} else {
			_, err = s.store.PG.Exec(r.Context(), `
				UPDATE landings SET name=$1, landing_type=$2, group_name=$3, url=$4, updated_at=now()
				WHERE id=$5
			`, name, ltype, group, urlVal, id)
			if err != nil {
				writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
				return
			}
		}
		_ = s.engine.ReloadSnapshot(r.Context())
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
		return
	}

	var body struct {
		Name  string `json:"name"`
		Type  string `json:"type"`
		Group string `json:"group"`
		URL   string `json:"url"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	if strings.TrimSpace(body.Name) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Название лендинга обязательно"})
		return
	}
	if strings.TrimSpace(body.Group) == "" {
		body.Group = "Общие"
	}
	_, err := s.store.PG.Exec(r.Context(), `
		UPDATE landings SET name=$1, landing_type=$2, group_name=$3, url=$4, updated_at=now()
		WHERE id=$5
	`, strings.TrimSpace(body.Name), body.Type, strings.TrimSpace(body.Group), strings.TrimSpace(body.URL), id)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	_ = s.engine.ReloadSnapshot(r.Context())
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleDeleteLanding(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	_, _ = s.store.PG.Exec(r.Context(), `DELETE FROM landings WHERE id=$1`, id)
	_ = s.engine.ReloadSnapshot(r.Context())
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handlePreviewLanding(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	var lp models.Landing
	err := s.store.PG.QueryRow(r.Context(), `
		SELECT id, name, landing_type, COALESCE(url, ''), COALESCE(storage_path, '')
		FROM landings WHERE id=$1
	`, id).Scan(&lp.ID, &lp.Name, &lp.Type, &lp.URL, &lp.StoragePath)
	if err != nil {
		http.Error(w, "Лендинг не найден", http.StatusNotFound)
		return
	}
	if err := s.landings.ServePreview(w, &lp); err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
	}
}

/* ==================== OFFERS, NETWORKS, SOURCES, DOMAINS ==================== */
func (s *Server) handleListOffers(w http.ResponseWriter, r *http.Request) {
	fromStr := strings.TrimSpace(r.URL.Query().Get("from"))
	toStr := strings.TrimSpace(r.URL.Query().Get("to"))
	statsByID := s.loadEntityStats(r.Context(), "offer_id", fromStr, toStr)

	rows, err := s.store.PG.Query(r.Context(), `
		SELECT o.id, o.name, o.network_id, COALESCE(n.name, '—'), o.url, o.country, o.payout, o.daily_cap, o.status
		FROM offers o LEFT JOIN affiliate_networks n ON n.id = o.network_id
		ORDER BY o.created_at DESC`)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	defer rows.Close()
	out := []models.Offer{}
	for rows.Next() {
		var o models.Offer
		if err := rows.Scan(&o.ID, &o.Name, &o.NetworkID, &o.NetworkName, &o.URL, &o.Country, &o.Payout, &o.DailyCap, &o.Status); err == nil {
			if st, ok := statsByID[o.ID]; ok {
				o.Clicks = st.clicks
				o.UniqueClicks = st.unique
				o.BotsCount = st.bots
				o.Leads = st.leads
				o.Cost = st.cost
				o.Revenue = st.revenue
				o.Profit = st.revenue - st.cost
				if st.clicks > 0 {
					o.BotsPercent = (float64(st.bots) / float64(st.clicks)) * 100
					o.CR = (float64(st.leads) / float64(st.clicks)) * 100
				}
				if st.cost > 0 {
					o.ROI = (o.Profit / st.cost) * 100
				}
			}
			out = append(out, o)
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) handleCreateOffer(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name      string  `json:"name"`
		NetworkID *string `json:"networkId"`
		URL       string  `json:"url"`
		Country   string  `json:"country"`
		Payout    float64 `json:"payout"`
		DailyCap  int     `json:"dailyCap"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	if strings.TrimSpace(body.Name) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Название оффера обязательно"})
		return
	}
	if !strings.HasPrefix(strings.ToLower(strings.TrimSpace(body.URL)), "http://") &&
		!strings.HasPrefix(strings.ToLower(strings.TrimSpace(body.URL)), "https://") {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "URL оффера должен начинаться с http:// или https://"})
		return
	}
	var id string
	err := s.store.PG.QueryRow(r.Context(), `
		INSERT INTO offers (name, network_id, url, country, payout, daily_cap)
		VALUES ($1, $2, $3, $4, $5, $6) RETURNING id
	`, body.Name, body.NetworkID, body.URL, body.Country, body.Payout, body.DailyCap).Scan(&id)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	_ = s.engine.ReloadSnapshot(r.Context())
	writeJSON(w, http.StatusCreated, map[string]string{"id": id})
}

func (s *Server) handleUpdateOffer(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	var body struct {
		Name      string  `json:"name"`
		NetworkID *string `json:"networkId"`
		URL       string  `json:"url"`
		Country   string  `json:"country"`
		Payout    float64 `json:"payout"`
		DailyCap  int     `json:"dailyCap"`
		Status    string  `json:"status"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	if strings.TrimSpace(body.Name) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Название оффера обязательно"})
		return
	}
	if !strings.HasPrefix(strings.ToLower(strings.TrimSpace(body.URL)), "http://") &&
		!strings.HasPrefix(strings.ToLower(strings.TrimSpace(body.URL)), "https://") {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "URL оффера должен начинаться с http:// или https://"})
		return
	}
	if body.Status == "" {
		body.Status = "active"
	}
	if body.NetworkID != nil && strings.TrimSpace(*body.NetworkID) == "" {
		body.NetworkID = nil
	}
	_, err := s.store.PG.Exec(r.Context(), `
		UPDATE offers SET name=$1, network_id=$2, url=$3, country=$4, payout=$5, daily_cap=$6, status=$7
		WHERE id=$8
	`, strings.TrimSpace(body.Name), body.NetworkID, strings.TrimSpace(body.URL), strings.TrimSpace(body.Country), body.Payout, body.DailyCap, body.Status, id)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	_ = s.engine.ReloadSnapshot(r.Context())
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleDeleteOffer(w http.ResponseWriter, r *http.Request) {
	_, _ = s.store.PG.Exec(r.Context(), `DELETE FROM offers WHERE id=$1`, chi.URLParam(r, "id"))
	_ = s.engine.ReloadSnapshot(r.Context())
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleListNetworks(w http.ResponseWriter, r *http.Request) {
	fromStr := strings.TrimSpace(r.URL.Query().Get("from"))
	toStr := strings.TrimSpace(r.URL.Query().Get("to"))
	offerStats := s.loadEntityStats(r.Context(), "offer_id", fromStr, toStr)

	// Map each offer_id -> network_id so network metrics aggregate all its offers
	netStats := make(map[string]entityStatAgg)
	if oRows, err := s.store.PG.Query(r.Context(), `SELECT id, network_id FROM offers WHERE network_id IS NOT NULL`); err == nil {
		for oRows.Next() {
			var oid, nid string
			if err := oRows.Scan(&oid, &nid); err == nil {
				if st, ok := offerStats[oid]; ok {
					cur := netStats[nid]
					cur.clicks += st.clicks
					cur.unique += st.unique
					cur.bots += st.bots
					cur.leads += st.leads
					cur.cost += st.cost
					cur.revenue += st.revenue
					netStats[nid] = cur
				}
			}
		}
		oRows.Close()
	}

	rows, err := s.store.PG.Query(r.Context(), `
		SELECT n.id, n.name, n.postback_template, n.offer_params,
		       (SELECT count(*) FROM offers o WHERE o.network_id = n.id)
		FROM affiliate_networks n ORDER BY n.created_at DESC`)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	defer rows.Close()
	out := []models.AffiliateNetwork{}
	for rows.Next() {
		var n models.AffiliateNetwork
		if err := rows.Scan(&n.ID, &n.Name, &n.PostbackTemplate, &n.OfferParams, &n.OffersCount); err == nil {
			if st, ok := netStats[n.ID]; ok {
				n.Clicks = st.clicks
				n.UniqueClicks = st.unique
				n.BotsCount = st.bots
				n.Leads = st.leads
				n.Cost = st.cost
				n.Revenue = st.revenue
				n.Profit = st.revenue - st.cost
				if st.clicks > 0 {
					n.BotsPercent = (float64(st.bots) / float64(st.clicks)) * 100
					n.CR = (float64(st.leads) / float64(st.clicks)) * 100
				}
				if st.cost > 0 {
					n.ROI = (n.Profit / st.cost) * 100
				}
			}
			out = append(out, n)
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) handleCreateNetwork(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name        string `json:"name"`
		Postback    string `json:"postback"`
		OfferParams string `json:"offerParams"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	if strings.TrimSpace(body.Name) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Название партнёрки обязательно"})
		return
	}
	var id string
	err := s.store.PG.QueryRow(r.Context(), `
		INSERT INTO affiliate_networks (name, postback_template, offer_params)
		VALUES ($1, $2, $3) RETURNING id
	`, body.Name, body.Postback, body.OfferParams).Scan(&id)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusCreated, map[string]string{"id": id})
}

func (s *Server) handleUpdateNetwork(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	var body struct {
		Name        string `json:"name"`
		Postback    string `json:"postback"`
		OfferParams string `json:"offerParams"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	if strings.TrimSpace(body.Name) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Название партнёрки обязательно"})
		return
	}
	_, err := s.store.PG.Exec(r.Context(), `
		UPDATE affiliate_networks SET name=$1, postback_template=$2, offer_params=$3
		WHERE id=$4
	`, strings.TrimSpace(body.Name), strings.TrimSpace(body.Postback), strings.TrimSpace(body.OfferParams), id)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleDeleteNetwork(w http.ResponseWriter, r *http.Request) {
	_, _ = s.store.PG.Exec(r.Context(), `DELETE FROM affiliate_networks WHERE id=$1`, chi.URLParam(r, "id"))
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleListSources(w http.ResponseWriter, r *http.Request) {
	fromStr := strings.TrimSpace(r.URL.Query().Get("from"))
	toStr := strings.TrimSpace(r.URL.Query().Get("to"))
	statsByName := s.loadEntityStats(r.Context(), "source_name", fromStr, toStr)

	rows, err := s.store.PG.Query(r.Context(), `
		SELECT ts.id, ts.name, ts.postback_url, ts.params_template,
		       (SELECT count(*) FROM campaigns c WHERE c.source_id = ts.id OR c.source_name = ts.name)
		FROM traffic_sources ts ORDER BY ts.created_at DESC`)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	defer rows.Close()
	out := []models.TrafficSource{}
	for rows.Next() {
		var ts models.TrafficSource
		if err := rows.Scan(&ts.ID, &ts.Name, &ts.PostbackURL, &ts.ParamsTemplate, &ts.CampaignsCount); err == nil {
			if st, ok := statsByName[ts.Name]; ok {
				ts.Clicks = st.clicks
				ts.UniqueClicks = st.unique
				ts.BotsCount = st.bots
				ts.Leads = st.leads
				ts.Cost = st.cost
				ts.Revenue = st.revenue
				ts.Profit = st.revenue - st.cost
				if st.clicks > 0 {
					ts.BotsPercent = (float64(st.bots) / float64(st.clicks)) * 100
					ts.CR = (float64(st.leads) / float64(st.clicks)) * 100
				}
				if st.cost > 0 {
					ts.ROI = (ts.Profit / st.cost) * 100
				}
			}
			out = append(out, ts)
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) handleCreateSource(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name   string `json:"name"`
		S2S    string `json:"s2s"`
		Params string `json:"params"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	if strings.TrimSpace(body.Name) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Название источника обязательно"})
		return
	}
	var id string
	err := s.store.PG.QueryRow(r.Context(), `
		INSERT INTO traffic_sources (name, postback_url, params_template)
		VALUES ($1, $2, $3) RETURNING id
	`, body.Name, body.S2S, body.Params).Scan(&id)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusCreated, map[string]string{"id": id})
}

func (s *Server) handleUpdateSource(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	var body struct {
		Name   string `json:"name"`
		S2S    string `json:"s2s"`
		Params string `json:"params"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	if strings.TrimSpace(body.Name) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Название источника обязательно"})
		return
	}
	_, err := s.store.PG.Exec(r.Context(), `
		UPDATE traffic_sources SET name=$1, postback_url=$2, params_template=$3
		WHERE id=$4
	`, strings.TrimSpace(body.Name), strings.TrimSpace(body.S2S), strings.TrimSpace(body.Params), id)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleDeleteSource(w http.ResponseWriter, r *http.Request) {
	_, _ = s.store.PG.Exec(r.Context(), `DELETE FROM traffic_sources WHERE id=$1`, chi.URLParam(r, "id"))
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleListDomains(w http.ResponseWriter, r *http.Request) {
	rows, err := s.store.PG.Query(r.Context(), `
		SELECT d.id, d.domain, d.ssl_status, d.default_campaign_id::text, d.created_at,
		       (SELECT count(*) FROM campaigns c WHERE lower(c.domain_name) = lower(d.domain))
		FROM domains d ORDER BY d.created_at DESC`)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	defer rows.Close()
	out := []models.Domain{}
	for rows.Next() {
		var d models.Domain
		if err := rows.Scan(&d.ID, &d.Domain, &d.SSLStatus, &d.DefaultCampaignID, &d.CreatedAt, &d.CampaignsCount); err == nil {
			switch {
			case strings.Contains(d.SSLStatus, "Проверка"):
				d.Status = "checking"
			case strings.Contains(d.SSLStatus, "Не припаркован") || strings.Contains(d.SSLStatus, "Ошибка"):
				d.Status = "error"
			case strings.Contains(d.SSLStatus, "Ожидает DNS") || strings.Contains(d.SSLStatus, "SSL не выдан"):
				d.Status = "warning"
			default:
				d.Status = "online"
			}
			out = append(out, d)
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) handleCreateDomain(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Domain string `json:"domain"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	dom := strings.ToLower(strings.TrimSpace(body.Domain))
	dom = strings.TrimPrefix(dom, "https://")
	dom = strings.TrimPrefix(dom, "http://")
	if idx := strings.IndexAny(dom, "/?"); idx >= 0 {
		dom = dom[:idx]
	}
	dom = strings.TrimSuffix(dom, ".")
	if dom == "" || (!strings.Contains(dom, ".") && dom != "localhost") {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Укажите корректное доменное имя (например, trk.example.com)"})
		return
	}

	// Instant duplicate check before any DNS/HTTP calls
	var exists bool
	_ = s.store.PG.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM domains WHERE lower(domain) = $1)`, dom).Scan(&exists)
	if exists {
		writeJSON(w, http.StatusConflict, map[string]string{"error": fmt.Sprintf("Домен «%s» уже добавлен в систему", dom)})
		return
	}

	initialSSL := "Проверка DNS / SSL..."
	var id string
	err := s.store.PG.QueryRow(r.Context(), `
		INSERT INTO domains (domain, ssl_status) VALUES ($1, $2) RETURNING id
	`, dom, initialSSL).Scan(&id)
	if err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "duplicate") || strings.Contains(err.Error(), "23505") {
			writeJSON(w, http.StatusConflict, map[string]string{"error": fmt.Sprintf("Домен «%s» уже добавлен в систему", dom)})
			return
		}
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	_ = s.engine.ReloadSnapshot(r.Context())

	// Run real DNS / instanceID / SSL verification asynchronously so UI updates immediately
	go func(domainID, domainName string) {
		sslStatus, _, _ := s.verifyDomainParking(domainName)
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_, _ = s.store.PG.Exec(ctx, `UPDATE domains SET ssl_status=$1 WHERE id=$2`, sslStatus, domainID)
	}(id, dom)

	writeJSON(w, http.StatusCreated, map[string]string{"id": id, "domain": dom, "ssl": initialSSL, "status": "checking"})
}

func (s *Server) handleUpdateDomain(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	var body struct {
		DefaultCampaignID *string `json:"defaultCampaignId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	var defID any = nil
	if body.DefaultCampaignID != nil && strings.TrimSpace(*body.DefaultCampaignID) != "" {
		defID = strings.TrimSpace(*body.DefaultCampaignID)
	}
	if _, err := s.store.PG.Exec(r.Context(), `UPDATE domains SET default_campaign_id = $1 WHERE id = $2`, defID, id); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	_ = s.engine.ReloadSnapshot(r.Context())
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "defaultCampaignId": defID})
}

func (s *Server) handleCheckDomain(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	var dom string
	if err := s.store.PG.QueryRow(r.Context(), `SELECT domain FROM domains WHERE id=$1`, id).Scan(&dom); err != nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "domain not found"})
		return
	}
	sslStatus, status, _ := s.verifyDomainParking(dom)
	_, _ = s.store.PG.Exec(r.Context(), `UPDATE domains SET ssl_status=$1 WHERE id=$2`, sslStatus, id)
	writeJSON(w, http.StatusOK, map[string]string{"domain": dom, "ssl": sslStatus, "status": status})
}

func (s *Server) handleDeleteDomain(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	transferTo := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("transferTo")))

	var dom string
	if err := s.store.PG.QueryRow(r.Context(), `SELECT domain FROM domains WHERE id=$1`, id).Scan(&dom); err != nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "domain not found"})
		return
	}

	var campCount int
	_ = s.store.PG.QueryRow(r.Context(), `SELECT count(*) FROM campaigns WHERE lower(domain_name) = lower($1)`, dom).Scan(&campCount)

	if campCount > 0 {
		if transferTo == "" {
			writeJSON(w, http.StatusConflict, map[string]any{
				"error":     "К домену привязаны кампании. Выберите домен для переноса.",
				"campaigns": campCount,
			})
			return
		}
		if _, err := s.store.PG.Exec(r.Context(), `UPDATE campaigns SET domain_name=$1, updated_at=now() WHERE lower(domain_name)=lower($2)`, transferTo, dom); err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
			return
		}
	}

	_, _ = s.store.PG.Exec(r.Context(), `DELETE FROM domains WHERE id=$1`, id)
	_ = s.engine.ReloadSnapshot(r.Context())
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "transferred": campCount})
}

/* ==================== PREFERENCES & SYSTEM SETTINGS ==================== */
func (s *Server) handleGetPreference(w http.ResponseWriter, r *http.Request) {
	key := chi.URLParam(r, "key")
	var raw []byte
	err := s.store.PG.QueryRow(r.Context(), `SELECT pref_value FROM ui_preferences WHERE pref_key=$1`, key).Scan(&raw)
	if err != nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "not found"})
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(raw)
}

func (s *Server) handleSavePreference(w http.ResponseWriter, r *http.Request) {
	key := chi.URLParam(r, "key")
	raw, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad body"})
		return
	}
	_, err = s.store.PG.Exec(r.Context(), `
		INSERT INTO ui_preferences (pref_key, pref_value, updated_at)
		VALUES ($1, $2::jsonb, now())
		ON CONFLICT (pref_key) DO UPDATE SET pref_value = EXCLUDED.pref_value, updated_at = now()
	`, key, string(raw))
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleGetSettings(w http.ResponseWriter, r *http.Request) {
	rows, err := s.store.PG.Query(r.Context(), `SELECT setting_key, setting_value FROM system_settings`)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	defer rows.Close()
	out := map[string]string{}
	for rows.Next() {
		var k, v string
		if err := rows.Scan(&k, &v); err == nil {
			out[k] = v
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) handleSaveSettings(w http.ResponseWriter, r *http.Request) {
	var body map[string]string
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	for k, v := range body {
		_, _ = s.store.PG.Exec(r.Context(), `
			INSERT INTO system_settings (setting_key, setting_value, updated_at)
			VALUES ($1, $2, now())
			ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_at = now()
		`, k, v)
	}
	// Apply ClickHouse TTL when clickhouse_ttl_days is updated (ts is DateTime64 so wrap with toDateTime)
	if ttlStr, ok := body["clickhouse_ttl_days"]; ok {
		if days, err := strconv.Atoi(strings.TrimSpace(ttlStr)); err == nil && days >= 7 && days <= 3650 {
			_ = s.store.CH.Exec(r.Context(), fmt.Sprintf("ALTER TABLE traxio.clicks MODIFY TTL toDateTime(ts) + INTERVAL %d DAY", days))
			_ = s.store.CH.Exec(r.Context(), fmt.Sprintf("ALTER TABLE traxio.lp_clicks MODIFY TTL toDateTime(ts) + INTERVAL %d DAY", days))
		}
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}
