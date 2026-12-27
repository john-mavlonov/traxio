package engine

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"math/rand/v2"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/google/uuid"

	"traxio/internal/db"
	"traxio/internal/models"
)

type smartCHCtxKey struct{}

func WithSmartCH(ctx context.Context) context.Context {
	return context.WithValue(ctx, smartCHCtxKey{}, true)
}

func IsSmartCH(ctx context.Context) bool {
	v, _ := ctx.Value(smartCHCtxKey{}).(bool)
	return v
}

type Snapshot struct {
	ByAlias  map[string]*models.Campaign
	ByToken  map[string]*models.Campaign
	ByDomain map[string]*models.Campaign
	Offers   map[string]models.Offer
	Landings map[string]models.Landing
}

type RouteResult struct {
	Click       models.ClickEvent
	Stream      *models.Stream
	Landing     *models.Landing
	Offer       *models.Offer
	RedirectURL string
	CustomHTML  string
	ActionType  string
	SchemaType  string
}

type Engine struct {
	store    *db.Store
	detector *Detector
	snap     atomic.Pointer[Snapshot]

	clickCh chan models.ClickEvent

	subMu sync.RWMutex
	subs  map[chan models.ClickEvent]struct{}

	pendingJSMu sync.Mutex
	pendingJS   map[string]*PendingJSChallenge
	verifiedJS  map[string]VerifiedJSEntry

	lpTelMu sync.Mutex
	lpTel   map[string]PendingLPTelemetry

	verifiedFbMu sync.Mutex
	verifiedFb   map[string]VerifiedFallbackEntry
}

func New(store *db.Store, detector *Detector) *Engine {
	e := &Engine{
		store:      store,
		detector:   detector,
		clickCh:    make(chan models.ClickEvent, 8192),
		subs:       make(map[chan models.ClickEvent]struct{}),
		pendingJS:  make(map[string]*PendingJSChallenge),
		verifiedJS: make(map[string]VerifiedJSEntry),
		lpTel:      make(map[string]PendingLPTelemetry),
		verifiedFb: make(map[string]VerifiedFallbackEntry),
	}
	e.snap.Store(&Snapshot{
		ByAlias:  map[string]*models.Campaign{},
		ByToken:  map[string]*models.Campaign{},
		ByDomain: map[string]*models.Campaign{},
		Offers:   map[string]models.Offer{},
		Landings: map[string]models.Landing{},
	})
	return e
}

func (e *Engine) GeoIndex() *GeoIndex {
	if e == nil || e.detector == nil {
		return nil
	}
	return e.detector.GeoIndex
}

func (e *Engine) StartWorkers(ctx context.Context) {
	go e.clickBatchWorker(ctx)
}

func (e *Engine) SubscribeLogs() chan models.ClickEvent {
	ch := make(chan models.ClickEvent, 64)
	e.subMu.Lock()
	e.subs[ch] = struct{}{}
	e.subMu.Unlock()
	return ch
}

func (e *Engine) UnsubscribeLogs(ch chan models.ClickEvent) {
	e.subMu.Lock()
	delete(e.subs, ch)
	e.subMu.Unlock()
	close(ch)
}

func (e *Engine) publishLog(ev models.ClickEvent) {
	e.subMu.RLock()
	for ch := range e.subs {
		select {
		case ch <- ev:
		default:
		}
	}
	e.subMu.RUnlock()
}

func (e *Engine) ReloadSnapshot(ctx context.Context) error {
	s := &Snapshot{
		ByAlias:  map[string]*models.Campaign{},
		ByToken:  map[string]*models.Campaign{},
		ByDomain: map[string]*models.Campaign{},
		Offers:   map[string]models.Offer{},
		Landings: map[string]models.Landing{},
	}

	// Load Offers (including Affiliate Network OfferParams)
	oRows, err := e.store.PG.Query(ctx, `
		SELECT o.id, o.name, o.url, o.country, o.payout, o.daily_cap, o.status, COALESCE(n.offer_params, '')
		FROM offers o
		LEFT JOIN affiliate_networks n ON n.id = o.network_id
	`)
	if err == nil {
		defer oRows.Close()
		for oRows.Next() {
			var o models.Offer
			if err := oRows.Scan(&o.ID, &o.Name, &o.URL, &o.Country, &o.Payout, &o.DailyCap, &o.Status, &o.NetworkOfferParams); err == nil {
				s.Offers[o.ID] = o
			}
		}
	}

	// Load Landings
	lRows, err := e.store.PG.Query(ctx, `SELECT id, name, landing_type, group_name, url, storage_path, size_bytes, updated_at FROM landings`)
	if err == nil {
		defer lRows.Close()
		for lRows.Next() {
			var l models.Landing
			if err := lRows.Scan(&l.ID, &l.Name, &l.Type, &l.Group, &l.URL, &l.StoragePath, &l.SizeBytes, &l.UpdatedAt); err == nil {
				s.Landings[l.ID] = l
			}
		}
	}

	// Load Campaigns (exclude paused and archived so paused campaigns immediately stop serving traffic)
	campMap := map[string]*models.Campaign{}
	cRows, err := e.store.PG.Query(ctx, `
		SELECT id, name, alias, token, domain_name, source_name, cost_model, cost_value, status, COALESCE(smart_ch_redirect, FALSE), COALESCE(parameters_json, '[]'::jsonb)
		FROM campaigns WHERE status NOT IN ('paused', 'archived')`)
	if err != nil {
		return err
	}
	defer cRows.Close()
	for cRows.Next() {
		c := &models.Campaign{}
		var paramsRaw []byte
		if err := cRows.Scan(&c.ID, &c.Name, &c.Alias, &c.Token, &c.Domain, &c.Source, &c.CostModel, &c.CostValue, &c.Status, &c.SmartCHRedirect, &paramsRaw); err == nil {
			_ = json.Unmarshal(paramsRaw, &c.Parameters)
			campMap[c.ID] = c
			s.ByAlias[c.Alias] = c
			s.ByToken[c.Token] = c
		}
	}

	// Load explicit Default Campaigns (Index Page) per Domain
	dRows, err := e.store.PG.Query(ctx, `
		SELECT lower(domain), default_campaign_id::text
		FROM domains WHERE default_campaign_id IS NOT NULL`)
	if err == nil {
		defer dRows.Close()
		for dRows.Next() {
			var dom, defCampID string
			if err := dRows.Scan(&dom, &defCampID); err == nil {
				if c, ok := campMap[defCampID]; ok {
					s.ByDomain[dom] = c
				}
			}
		}
	}

	// Load Streams
	stRows, err := e.store.PG.Query(ctx, `
		SELECT id, campaign_id, position, name, stream_type, active, weight, schema_type, action_type, redirect_url,
		       landings_json, offers_json, filter_relation, filters_json, comment
		FROM streams ORDER BY position ASC`)
	if err != nil {
		return err
	}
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
			if c, ok := campMap[st.CampaignID]; ok {
				c.Streams = append(c.Streams, st)
			}
		}
	}

	// Sort each campaign's streams: forced -> regular -> default, then position
	typeOrder := map[string]int{"forced": 0, "regular": 1, "default": 2}
	for _, c := range campMap {
		sort.SliceStable(c.Streams, func(i, j int) bool {
			ti, tj := typeOrder[c.Streams[i].Type], typeOrder[c.Streams[j].Type]
			if ti != tj {
				return ti < tj
			}
			return c.Streams[i].Position < c.Streams[j].Position
		})
	}

	e.snap.Store(s)
	log.Printf("Engine snapshot reloaded: %d campaigns, %d offers, %d landings", len(campMap), len(s.Offers), len(s.Landings))
	return nil
}

func (e *Engine) ResolveDomainDefault(host string) (*models.Campaign, *Snapshot) {
	s := e.snap.Load()
	cleanHost := strings.ToLower(strings.Split(strings.TrimSpace(host), ":")[0])
	if cleanHost == "" {
		return nil, s
	}
	if c, ok := s.ByDomain[cleanHost]; ok {
		return c, s
	}
	return nil, s
}

func (e *Engine) ResolveCampaign(alias, token, host string) (*models.Campaign, *Snapshot) {
	s := e.snap.Load()
	if token != "" {
		if c, ok := s.ByToken[token]; ok {
			return c, s
		}
	}
	if alias != "" {
		if c, ok := s.ByAlias[alias]; ok {
			return c, s
		}
	}
	cleanHost := strings.ToLower(strings.Split(host, ":")[0])
	if c, ok := s.ByDomain[cleanHost]; ok {
		return c, s
	}
	return nil, s
}

func (e *Engine) Detector() *Detector {
	return e.detector
}

func (e *Engine) BanIP(ctx context.Context, ip string, reason string) {
	if e.store.Redis == nil || ip == "" {
		return
	}
	_ = e.store.Redis.Set(ctx, "traxio:ban:"+ip, reason, 7*24*time.Hour).Err()
}

func (e *Engine) IsIPBanned(ctx context.Context, ip string) (bool, string) {
	if e.store.Redis == nil || ip == "" {
		return false, ""
	}
	reason, err := e.store.Redis.Get(ctx, "traxio:ban:"+ip).Result()
	if err != nil {
		return false, ""
	}
	return true, reason
}

func (e *Engine) ProcessClick(ctx context.Context, r *http.Request, camp *models.Campaign, snap *Snapshot) RouteResult {
	start := time.Now()
	det := e.detector.Detect(r)
	if banned, reason := e.IsIPBanned(ctx, det.IP); banned {
		det.IsBot = true
		det.RiskScore = 100
		det.BotReason = "IP в Honeypot бан-листе: " + reason
	}
	q := r.URL.Query()
	clickID := uuid.NewString()[:12]

	isUniqCamp := e.checkAndMarkUnique(ctx, fmt.Sprintf("u:c:%s:%s", camp.ID, det.IP))
	isUniqGlob := e.checkAndMarkUnique(ctx, fmt.Sprintf("u:g:%s", det.IP))
	tzOffMin := e.getSystemTZOffsetMin(ctx)

	type streamMatch struct {
		stream       *models.Stream
		reason       string
		triggerKey   string
		isUniqStream bool
	}

	var matchedStream *models.Stream
	verdictReason := "Поток не найден"
	matchedFilterKey := ""
	matchedIsUniqStream := true
	regularWeighted := make([]streamMatch, 0, 4)

	for i := range camp.Streams {
		st := &camp.Streams[i]
		if !st.Active {
			continue
		}
		if st.Type == "regular" && st.Weight <= 0 {
			continue
		}
		// Check uniqueness WITHOUT marking Redis so non-matching streams never pollute uniqueness keys!
		isUniqStream := e.isUniqueKey(ctx, fmt.Sprintf("u:s:%s:%s", st.ID, det.IP))
		ok, reason, triggerKey := EvaluateStreamFiltersDetailed(ctx, e.store.Redis, *st, EvalInput{
			Detected:         det,
			Query:            q,
			Campaign:         camp,
			CampaignID:       camp.ID,
			StreamID:         st.ID,
			IsUniqueCampaign: isUniqCamp,
			IsUniqueStream:   isUniqStream,
			IsUniqueGlobal:   isUniqGlob,
			GeoIndex:         e.GeoIndex(),
			TZOffsetMin:      tzOffMin,
		})
		if ok {
			// Enforce Offer Daily Cap (#7): if stream has offers and ALL of them hit daily cap, skip stream
			if st.SchemaType == "landings_offers" && len(st.Offers) > 0 {
				avail := e.filterOffersByCap(ctx, st.Offers, snap)
				if len(avail) == 0 {
					continue
				}
			}
			// If regular stream has explicit split weight (< 100), collect for weighted rotation among matching regular streams
			if st.Type == "regular" && st.Weight > 0 && st.Weight < 100 {
				regularWeighted = append(regularWeighted, streamMatch{
					stream:       st,
					reason:       reason,
					triggerKey:   triggerKey,
					isUniqStream: isUniqStream,
				})
				continue
			}
			// If we already collected weighted regular streams and now reached default/catch-all, pick from weighted pool first
			if len(regularWeighted) > 0 && st.Type != "forced" {
				break
			}
			matchedStream = st
			verdictReason = reason
			matchedFilterKey = triggerKey
			matchedIsUniqStream = isUniqStream
			break
		}
	}

	if matchedStream == nil && len(regularWeighted) > 0 {
		totalW := 0
		for _, m := range regularWeighted {
			totalW += m.stream.Weight
		}
		picked := regularWeighted[0]
		if totalW > 0 {
			r := rand.IntN(totalW)
			acc := 0
			for _, m := range regularWeighted {
				acc += m.stream.Weight
				if r < acc {
					picked = m
					break
				}
			}
		}
		matchedStream = picked.stream
		verdictReason = picked.reason
		matchedFilterKey = picked.triggerKey
		matchedIsUniqStream = picked.isUniqStream
	}

	if matchedStream != nil {
		e.markUniqueKey(ctx, fmt.Sprintf("u:s:%s:%s", matchedStream.ID, det.IP))
		e.incrementStreamCap(ctx, matchedStream.ID)
	}

	res := RouteResult{
		Stream: matchedStream,
	}

	ev := models.ClickEvent{
		ClickID:          clickID,
		Timestamp:        time.Now().UTC(),
		TimeStr:          time.Now().Format("15:04:05"),
		CampaignID:       camp.ID,
		Campaign:         camp.Name,
		SourceName:       camp.Source,
		Domain:           camp.Domain,
		IP:               det.IP,
		Country:          det.Country,
		Region:           det.Region,
		City:             det.City,
		ISP:              det.ISP,
		MobileOperator:   det.MobileOperator,
		ConnectionType:   det.ConnectionType,
		DeviceType:       det.DeviceType,
		DeviceModel:      det.DeviceModel,
		OS:               det.OS,
		OSVersion:        det.OSVersion,
		Browser:          det.Browser,
		BrowserVersion:   det.BrowserVersion,
		Language:         det.Language,
		UserAgent:        det.UserAgent,
		XRequestedWith:   det.XRequestedWith,
		Referer:          det.Referer,
		Site:             resolveCampaignParam(camp, q, "site", det.Site, "site", "source"),
		SubID1:           resolveCampaignParam(camp, q, "sub_id_1", "", "sub_id_1", "sub1", "s1"),
		SubID2:           resolveCampaignParam(camp, q, "sub_id_2", "", "sub_id_2", "sub2", "s2"),
		SubID3:           resolveCampaignParam(camp, q, "sub_id_3", "", "sub_id_3", "sub3", "s3"),
		SubID4:           resolveCampaignParam(camp, q, "sub_id_4", "", "sub_id_4", "sub4", "s4"),
		SubID5:           resolveCampaignParam(camp, q, "sub_id_5", "", "sub_id_5", "sub5", "s5"),
		Keyword:          resolveCampaignParam(camp, q, "keyword", "", "keyword", "kw"),
		IsUniqueCampaign: boolU8(isUniqCamp),
		IsUniqueStream:   boolU8(matchedIsUniqStream),
		IsUniqueGlobal:   boolU8(isUniqGlob),
		IsBot:            boolU8(det.IsBot),
		IsProxy:          boolU8(det.IsProxy),
		IsEmptyReferer:   boolU8(det.IsEmptyReferer),
		Verdict:          "allowed",
		VerdictReason:    verdictReason,
		Cost:             camp.CostValue,
		RawRequest:       captureRawHTTPRequest(r),
	}

	if matchedStream != nil {
		ev.StreamID = matchedStream.ID
		ev.Stream = matchedStream.Name
		res.SchemaType = matchedStream.SchemaType
		res.ActionType = matchedStream.ActionType

		// Verdict reflects actual routing outcome AND the exact rule that triggered interception:
		// - forced/action triggered by bot/spy_tools filter -> "bot"
		// - forced/action triggered by proxy filter -> "proxy"
		// - forced/action triggered by any other rule (e.g. Sub ID 1, geo, schedule) -> "blocked" ("Перехват")
		// - regular/default stream to offer/landing/redirect -> "allowed" (is_bot / is_proxy flags still preserved!)
		isCloaked := matchedStream.Type == "forced" || matchedStream.SchemaType == "action"
		if isCloaked {
			switch matchedFilterKey {
			case "bot", "spy_tools":
				ev.Verdict = "bot"
				if det.BotReason != "" {
					ev.VerdictReason = det.BotReason
				}
			case "proxy":
				ev.Verdict = "proxy"
				if det.BotReason != "" {
					ev.VerdictReason = det.BotReason
				}
			default:
				ev.Verdict = "blocked"
			}
		} else {
			ev.Verdict = "allowed"
		}

		switch matchedStream.SchemaType {
		case "redirect":
			res.RedirectURL = replaceMacros(matchedStream.RedirectURL, ev, q)
			prefix302 := "302 → "
			if IsSmartCH(ctx) {
				prefix302 = "302+CH → "
			}
			ev.Destination = prefix302 + res.RedirectURL
		case "action":
			if matchedStream.ActionType == "local_whitepage" && len(matchedStream.Landings) > 0 {
				if lp, ok := snap.Landings[matchedStream.Landings[0].LandingID]; ok {
					lpCopy := lp
					res.Landing = &lpCopy
					ev.LandingID = lp.ID
					ev.LandingName = lp.Name
					ev.LPViewed = 1
					ev.Destination = "White: " + lp.Name
				}
			} else if matchedStream.ActionType == "show_html" {
				res.CustomHTML = replaceMacros(matchedStream.RedirectURL, ev, q)
				ev.Destination = "Action: HTML"
			} else {
				ev.Destination = "Action: " + matchedStream.ActionType
			}
		case "landings_offers":
			if lpItem := pickWeightedLanding(matchedStream.Landings); lpItem != nil {
				if lp, ok := snap.Landings[lpItem.LandingID]; ok {
					lpCopy := lp
					res.Landing = &lpCopy
					ev.LandingID = lp.ID
					ev.LandingName = lp.Name
					ev.LPViewed = 1
					// External URL redirect landing
					if lp.StoragePath == "" && strings.TrimSpace(lp.URL) != "" {
						res.RedirectURL = replaceMacros(lp.URL, ev, q)
						res.Landing = nil
					}
				}
			}
			availOffers := e.filterOffersByCap(ctx, matchedStream.Offers, snap)
			if ofItem := pickWeightedOffer(availOffers); ofItem != nil {
				if of, ok := snap.Offers[ofItem.OfferID]; ok {
					ofCopy := of
					res.Offer = &ofCopy
					ev.OfferID = of.ID
					ev.OfferName = of.Name
					if res.RedirectURL == "" {
						rawOfferURL := appendOfferParams(of.URL, of.NetworkOfferParams)
						res.RedirectURL = replaceMacros(rawOfferURL, ev, q)
					}
				}
			}
			if ev.LandingName != "" && res.Offer != nil {
				ev.Destination = fmt.Sprintf("LP: %s → %s", ev.LandingName, res.Offer.Name)
			} else if res.Offer != nil {
				prefix302 := "302 → "
				if IsSmartCH(ctx) {
					prefix302 = "302+CH → "
				}
				ev.Destination = prefix302 + res.Offer.Name
			} else if ev.LandingName != "" {
				ev.Destination = "LP: " + ev.LandingName
			}
		}
	} else {
		res.SchemaType = "action"
		res.ActionType = "nothing"
		ev.Destination = "Нет подходящего потока"
	}

	ev.LatencyMs = float32(time.Since(start).Microseconds()) / 1000.0
	res.Click = ev

	// For JS Challenge redirect, defer ClickHouse emission until /t/js-verify (or 12s no-JS bot timeout)
	// so every visit is recorded EXACTLY ONCE with enriched JS telemetry.
	if IsJSChallengeAction(res.ActionType) && res.RedirectURL != "" && res.Landing == nil {
		return res
	}

	// Async record to ClickHouse + Live Logs
	e.emitClick(ev)

	return res
}

func appendOfferParams(baseURL, offerParams string) string {
	p := strings.TrimSpace(offerParams)
	p = strings.TrimLeft(p, "?&")
	if p == "" || strings.TrimSpace(baseURL) == "" {
		return baseURL
	}
	if strings.Contains(baseURL, "?") {
		return baseURL + "&" + p
	}
	return baseURL + "?" + p
}

func (e *Engine) getSystemTZOffsetMin(ctx context.Context) int {
	var raw string
	_ = e.store.PG.QueryRow(ctx, `SELECT setting_value FROM system_settings WHERE setting_key='timezone' LIMIT 1`).Scan(&raw)
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return 180 // UTC+3 default
	}
	up := strings.ToUpper(raw)
	if up == "UTC" || up == "GMT" || up == "UTC+0" || up == "UTC-0" {
		return 0
	}
	if strings.HasPrefix(up, "UTC+") {
		var h int
		_, _ = fmt.Sscanf(up, "UTC+%d", &h)
		return h * 60
	}
	if strings.HasPrefix(up, "UTC-") {
		var h int
		_, _ = fmt.Sscanf(up, "UTC-%d", &h)
		return -h * 60
	}
	if loc, err := time.LoadLocation(raw); err == nil {
		_, sec := time.Now().In(loc).Zone()
		return sec / 60
	}
	return 180
}

func (e *Engine) isUniqueKey(ctx context.Context, key string) bool {
	if e.store.Redis == nil {
		return true
	}
	n, err := e.store.Redis.Exists(ctx, "traxio:"+key).Result()
	if err != nil {
		return true
	}
	return n == 0
}

func (e *Engine) markUniqueKey(ctx context.Context, key string) {
	if e.store.Redis == nil {
		return
	}
	_ = e.store.Redis.SetNX(ctx, "traxio:"+key, "1", 24*time.Hour).Err()
}

func (e *Engine) checkAndMarkUnique(ctx context.Context, key string) bool {
	if e.store.Redis == nil {
		return true
	}
	ok, err := e.store.Redis.SetNX(ctx, "traxio:"+key, "1", 24*time.Hour).Result()
	if err != nil {
		return true
	}
	return ok
}

func (e *Engine) IsOfferCapReached(ctx context.Context, offerID string, dailyCap int) bool {
	if dailyCap <= 0 || e.store.Redis == nil {
		return false
	}
	key := fmt.Sprintf("traxio:cap:offer:%s:%s", offerID, time.Now().UTC().Format("2006-01-02"))
	count, err := e.store.Redis.Get(ctx, key).Int()
	if err != nil {
		return false
	}
	return count >= dailyCap
}

func (e *Engine) GetSystemTZOffsetMin(ctx context.Context) int {
	return e.getSystemTZOffsetMin(ctx)
}

func (e *Engine) FilterOffersByCap(ctx context.Context, items []models.StreamOfferItem, snap *Snapshot) []models.StreamOfferItem {
	return e.filterOffersByCap(ctx, items, snap)
}

func (e *Engine) filterOffersByCap(ctx context.Context, items []models.StreamOfferItem, snap *Snapshot) []models.StreamOfferItem {
	out := make([]models.StreamOfferItem, 0, len(items))
	for _, it := range items {
		of, ok := snap.Offers[it.OfferID]
		if !ok {
			continue
		}
		if of.Status != "" && of.Status != "active" {
			continue
		}
		if of.DailyCap > 0 && e.IsOfferCapReached(ctx, of.ID, of.DailyCap) {
			continue
		}
		out = append(out, it)
	}
	return out
}

func (e *Engine) incrementStreamCap(ctx context.Context, streamID string) {
	if e.store.Redis == nil {
		return
	}
	now := time.Now().UTC()
	dayKey := fmt.Sprintf("traxio:cap:%s:%s", streamID, now.Format("2006-01-02"))
	hourKey := fmt.Sprintf("traxio:cap:%s:%s", streamID, now.Format("2006-01-02-15"))
	pipe := e.store.Redis.Pipeline()
	pipe.Incr(ctx, dayKey)
	pipe.Expire(ctx, dayKey, 48*time.Hour)
	pipe.Incr(ctx, hourKey)
	pipe.Expire(ctx, hourKey, 2*time.Hour)
	_, _ = pipe.Exec(ctx)
}

func (e *Engine) clickBatchWorker(ctx context.Context) {
	ticker := time.NewTicker(1 * time.Second)
	defer ticker.Stop()
	batch := make([]models.ClickEvent, 0, 512)
	var nextRetryAt time.Time

	flush := func() {
		if len(batch) == 0 {
			return
		}
		if !nextRetryAt.IsZero() && time.Now().Before(nextRetryAt) && ctx.Err() == nil {
			return
		}
		var lastErr error
		backoffs := []time.Duration{0, 500 * time.Millisecond, 1500 * time.Millisecond}
		for attempt, wait := range backoffs {
			if wait > 0 {
				select {
				case <-ctx.Done():
					return
				case <-time.After(wait):
				}
			}
			if err := e.insertClicksBatch(ctx, batch); err == nil {
				batch = batch[:0]
				nextRetryAt = time.Time{}
				return
			} else {
				lastErr = err
				log.Printf("clickhouse batch insert error (attempt %d/%d, %d rows): %v", attempt+1, len(backoffs), len(batch), err)
			}
		}
		nextRetryAt = time.Now().Add(5 * time.Second)
		// Retain failed batch in memory for next tick instead of dropping clicks (cap at 10,000 to bound RAM)
		if len(batch) > 10000 {
			dropped := len(batch) - 10000
			log.Printf("clickhouse buffer overflow: dropping %d oldest clicks (last err: %v)", dropped, lastErr)
			batch = append(batch[:0], batch[dropped:]...)
		}
	}

	for {
		select {
		case <-ctx.Done():
			flush()
			return
		case ev := <-e.clickCh:
			batch = append(batch, ev)
			if len(batch) >= 500 {
				flush()
			}
		case <-ticker.C:
			flush()
		}
	}
}

func (e *Engine) insertClicksBatch(ctx context.Context, rows []models.ClickEvent) error {
	b, err := e.store.CH.PrepareBatch(ctx, `
		INSERT INTO traxio.clicks (
			click_id, ts, campaign_id, campaign_name, stream_id, stream_name,
			landing_id, landing_name, offer_id, offer_name, source_name, domain,
			ip, country, region, city, isp, mobile_operator, connection_type,
			device_type, device_model, os, os_version, browser, browser_version, language, user_agent, x_requested_with, referer, site,
			sub_id_1, sub_id_2, sub_id_3, sub_id_4, sub_id_5, keyword,
			is_unique_campaign, is_unique_stream, is_unique_global,
			is_bot, is_proxy, is_empty_referer, lp_viewed, lp_clicked,
			verdict, verdict_reason, destination, cost, latency_ms, raw_request
		)`)
	if err != nil {
		return err
	}
	for _, r := range rows {
		if err := b.Append(
			r.ClickID, r.Timestamp, r.CampaignID, r.Campaign, r.StreamID, r.Stream,
			r.LandingID, r.LandingName, r.OfferID, r.OfferName, r.SourceName, r.Domain,
			r.IP, r.Country, r.Region, r.City, r.ISP, r.MobileOperator, r.ConnectionType,
			r.DeviceType, r.DeviceModel, r.OS, r.OSVersion, r.Browser, r.BrowserVersion, r.Language, r.UserAgent, r.XRequestedWith, r.Referer, r.Site,
			r.SubID1, r.SubID2, r.SubID3, r.SubID4, r.SubID5, r.Keyword,
			r.IsUniqueCampaign, r.IsUniqueStream, r.IsUniqueGlobal,
			r.IsBot, r.IsProxy, r.IsEmptyReferer, r.LPViewed, uint8(0),
			r.Verdict, r.VerdictReason, r.Destination, r.Cost, r.LatencyMs, r.RawRequest,
		); err != nil {
			return err
		}
	}
	return b.Send()
}

func pickWeightedLanding(items []models.StreamLandingItem) *models.StreamLandingItem {
	if len(items) == 0 {
		return nil
	}
	total := 0
	for _, it := range items {
		if it.Weight > 0 {
			total += it.Weight
		}
	}
	if total <= 0 {
		return &items[0]
	}
	r := rand.IntN(total)
	acc := 0
	for i := range items {
		acc += items[i].Weight
		if r < acc {
			return &items[i]
		}
	}
	return &items[0]
}

func pickWeightedOffer(items []models.StreamOfferItem) *models.StreamOfferItem {
	if len(items) == 0 {
		return nil
	}
	total := 0
	for _, it := range items {
		if it.Weight > 0 {
			total += it.Weight
		}
	}
	if total <= 0 {
		return &items[0]
	}
	r := rand.IntN(total)
	acc := 0
	for i := range items {
		acc += items[i].Weight
		if r < acc {
			return &items[i]
		}
	}
	return &items[0]
}

func replaceMacros(raw string, ev models.ClickEvent, q url.Values) string {
	replacer := strings.NewReplacer(
		"{subid}", url.QueryEscape(ev.ClickID),
		"{country}", url.QueryEscape(ev.Country),
		"{city}", url.QueryEscape(ev.City),
		"{campaign_id}", url.QueryEscape(ev.CampaignID),
		"{stream_id}", url.QueryEscape(ev.StreamID),
		"{sub_id_1}", url.QueryEscape(ev.SubID1),
		"{sub_id_2}", url.QueryEscape(ev.SubID2),
		"{sub_id_3}", url.QueryEscape(ev.SubID3),
		"{keyword}", url.QueryEscape(ev.Keyword),
		"{fbclid}", url.QueryEscape(q.Get("fbclid")),
		"{gclid}", url.QueryEscape(q.Get("gclid")),
	)
	return replacer.Replace(raw)
}

func captureRawHTTPRequest(r *http.Request) string {
	if r == nil {
		return ""
	}
	headers := make(map[string]string, len(r.Header))
	for k, vals := range r.Header {
		lk := strings.ToLower(k)
		if lk == "cookie" || lk == "authorization" {
			headers[k] = "(скрыто)"
			continue
		}
		headers[k] = strings.Join(vals, ", ")
	}
	query := make(map[string]string)
	for k, vals := range r.URL.Query() {
		query[k] = strings.Join(vals, ", ")
	}
	payload := map[string]any{
		"method":     r.Method,
		"host":       r.Host,
		"path":       r.URL.Path,
		"rawQuery":   r.URL.RawQuery,
		"proto":      r.Proto,
		"remoteAddr": r.RemoteAddr,
		"query":      query,
		"headers":    headers,
	}
	b, err := json.Marshal(payload)
	if err != nil {
		return ""
	}
	if len(b) > 8192 {
		return string(b[:8192])
	}
	return string(b)
}

func boolU8(b bool) uint8 {
	if b {
		return 1
	}
	return 0
}
