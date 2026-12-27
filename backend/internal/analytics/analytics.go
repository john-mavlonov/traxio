package analytics

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"time"

	"traxio/internal/db"
	"traxio/internal/models"
)

type Service struct {
	store *db.Store
}

func NewService(store *db.Store) *Service {
	return &Service{store: store}
}

type DashboardSummary struct {
	Clicks           uint64  `json:"clicks"`
	UniqueCampaign   uint64  `json:"unique"`
	UniqueStream     uint64  `json:"uniqueStream"`
	UniqueGlobal     uint64  `json:"uniqueGlobal"`
	Bots             uint64  `json:"bots"`
	Proxies          uint64  `json:"proxies"`
	EmptyReferrers   uint64  `json:"emptyReferrers"`
	LPViews          uint64  `json:"lpViews"`
	LPClicks         uint64  `json:"lpClicks"`
	Conversions      uint64  `json:"conversions"`
	Leads            uint64  `json:"leads"`
	Sales            uint64  `json:"sales"`
	Deposits         uint64  `json:"deposits"`
	Registrations    uint64  `json:"registrations"`
	Rejected         uint64  `json:"rejected"`
	Trash            uint64  `json:"trash"`
	Cost             float64 `json:"cost"`
	RevenueConfirmed float64 `json:"revenue"`
	RevenueAll       float64 `json:"revenueAll"`
	Profit           float64 `json:"profit"`
	ROI              float64 `json:"roi"`
}

type TrafficPoint struct {
	Hour        string  `json:"hour"`
	Clicks      uint64  `json:"clicks"`
	Unique      uint64  `json:"unique"`
	Bots        uint64  `json:"bots"`
	Proxies     uint64  `json:"proxies"`
	Conversions uint64  `json:"conversions"`
	Leads       uint64  `json:"leads"`
	Cost        float64 `json:"cost"`
	Revenue     float64 `json:"revenue"`
	Profit      float64 `json:"profit"`
}

type TopBlockRow struct {
	Name        string  `json:"name"`
	Clicks      uint64  `json:"clicks"`
	Unique      uint64  `json:"unique"`
	Bots        uint64  `json:"bots"`
	Conversions uint64  `json:"conversions"`
	Cost        float64 `json:"cost"`
	Revenue     float64 `json:"revenue"`
	Profit      float64 `json:"profit"`
	ROI         float64 `json:"roi"`
}

type DashboardResponse struct {
	Summary      DashboardSummary         `json:"summary"`
	PrevSummary  *DashboardSummary        `json:"prevSummary,omitempty"`
	ChartMode    string                   `json:"chartMode"` // hourly | daily
	Chart24h     []TrafficPoint           `json:"chart24h"`
	TopBlocks    map[string][]TopBlockRow `json:"topBlocks"`
	RecentClicks []models.ClickEvent      `json:"recentClicks"`
}

var allowedEntityCols = map[string]string{
	"campaigns":   "campaign_name",
	"landings":    "landing_name",
	"offers":      "offer_name",
	"sources":     "source_name",
	"countries":   "country",
	"regions":     "region",
	"cities":      "city",
	"devices":     "device_type",
	"connections": "connection_type",
	"operators":   "mobile_operator",
	"isps":        "isp",
	"sites":       "site",
	"sub_id_1":    "sub_id_1",
	"sub_id_2":    "sub_id_2",
	"sub_id_3":    "sub_id_3",
	"sub_id_4":    "sub_id_4",
	"sub_id_5":    "sub_id_5",
	"keyword":     "keyword",
}

func parseDateBounds(fromStr, toStr string, tzOffsetMin int) (time.Time, time.Time) {
	// tzOffsetMin is JS getTimezoneOffset() (e.g. -420 for UTC+7, -180 for UTC+3)
	offset := time.Duration(tzOffsetMin) * time.Minute
	nowLocal := time.Now().UTC().Add(-offset)
	from, err1 := time.Parse("2006-01-02", fromStr)
	to, err2 := time.Parse("2006-01-02", toStr)
	if err1 != nil {
		from = time.Date(nowLocal.Year(), nowLocal.Month(), nowLocal.Day(), 0, 0, 0, 0, time.UTC)
	}
	if err2 != nil {
		to = time.Date(nowLocal.Year(), nowLocal.Month(), nowLocal.Day(), 23, 59, 59, 0, time.UTC)
	} else {
		to = to.Add(23*time.Hour + 59*time.Minute + 59*time.Second)
	}
	// Convert local day boundaries to UTC for ClickHouse comparison
	return from.Add(offset), to.Add(offset)
}

// GetSystemTimezone reads the configured report timezone from system_settings (e.g. "UTC+7", "UTC+3", "UTC-5").
// Returns: Go *time.Location, JS-style offsetMin (-offsetSec/60 for parseDateBounds), offsetSec (+25200 for UTC+7), and label.
func (s *Service) GetSystemTimezone(ctx context.Context) (*time.Location, int, int, string) {
	raw := "UTC+3"
	if s.store != nil && s.store.PG != nil {
		var saved string
		if err := s.store.PG.QueryRow(ctx, `SELECT setting_value FROM system_settings WHERE setting_key='timezone'`).Scan(&saved); err == nil && strings.TrimSpace(saved) != "" {
			raw = strings.TrimSpace(saved)
		}
	}
	// Support IANA timezone names if ever stored (e.g. "Asia/Almaty")
	if !strings.HasPrefix(strings.ToUpper(raw), "UTC") && !strings.HasPrefix(strings.ToUpper(raw), "GMT") {
		if loc, err := time.LoadLocation(raw); err == nil {
			_, offSec := time.Now().In(loc).Zone()
			return loc, -offSec / 60, offSec, raw
		}
	}
	// Parse UTC+H, UTC-H, UTC+H:MM, UTC+0
	up := strings.ToUpper(strings.TrimSpace(raw))
	rest := strings.TrimPrefix(strings.TrimPrefix(up, "UTC"), "GMT")
	rest = strings.TrimSpace(rest)
	if rest == "" || rest == "0" || rest == "+0" || rest == "-0" {
		return time.UTC, 0, 0, "UTC+0"
	}
	sign := 1
	if strings.HasPrefix(rest, "-") {
		sign = -1
		rest = rest[1:]
	} else if strings.HasPrefix(rest, "+") {
		rest = rest[1:]
	}
	hours, mins := 0, 0
	if parts := strings.SplitN(rest, ":", 2); len(parts) == 2 {
		hours, _ = strconv.Atoi(parts[0])
		mins, _ = strconv.Atoi(parts[1])
	} else {
		hours, _ = strconv.Atoi(rest)
	}
	offSec := sign * (hours*3600 + mins*60)
	return time.FixedZone(raw, offSec), -offSec / 60, offSec, raw
}

// ParseDateBoundsForSystemTZ converts local YYYY-MM-DD bounds to UTC using the configured system timezone.
func (s *Service) ParseDateBoundsForSystemTZ(ctx context.Context, fromStr, toStr string) (time.Time, time.Time) {
	_, sysOffMin, _, _ := s.GetSystemTimezone(ctx)
	return parseDateBounds(fromStr, toStr, sysOffMin)
}

func (s *Service) querySummary(ctx context.Context, campaignID string, from, to time.Time) DashboardSummary {
	where := "ts >= ? AND ts <= ?"
	args := []any{from, to}
	if campaignID != "" && campaignID != "all" {
		where += " AND campaign_id = ?"
		args = append(args, campaignID)
	}
	var sum DashboardSummary
	_ = s.store.CH.QueryRow(ctx, fmt.Sprintf(`
		SELECT
			count(),
			countIf(is_unique_campaign = 1),
			countIf(is_unique_stream = 1),
			countIf(is_unique_global = 1),
			countIf(is_bot = 1),
			countIf(is_proxy = 1),
			countIf(is_empty_referer = 1),
			countIf(lp_viewed = 1),
			sum(cost)
		FROM traxio.clicks
		WHERE %s
	`, where), args...).Scan(
		&sum.Clicks, &sum.UniqueCampaign, &sum.UniqueStream, &sum.UniqueGlobal,
		&sum.Bots, &sum.Proxies, &sum.EmptyReferrers, &sum.LPViews, &sum.Cost,
	)

	_ = s.store.CH.QueryRow(ctx, fmt.Sprintf(`
		SELECT count() FROM traxio.lp_clicks WHERE %s
	`, where), args...).Scan(&sum.LPClicks)

	_ = s.store.CH.QueryRow(ctx, fmt.Sprintf(`
		SELECT
			count(),
			countIf(status = 'lead'),
			countIf(status = 'sale'),
			countIf(status = 'deposit'),
			countIf(status = 'registration'),
			countIf(status = 'rejected'),
			countIf(status = 'trash'),
			sumIf(payout, status IN ('sale', 'deposit')),
			sum(payout)
		FROM traxio.conversions FINAL
		WHERE %s
	`, where), args...).Scan(
		&sum.Conversions, &sum.Leads, &sum.Sales, &sum.Deposits,
		&sum.Registrations, &sum.Rejected, &sum.Trash,
		&sum.RevenueConfirmed, &sum.RevenueAll,
	)

	sum.Profit = sum.RevenueConfirmed - sum.Cost
	if sum.Cost > 0 {
		sum.ROI = (sum.Profit / sum.Cost) * 100
	}
	return sum
}

func (s *Service) GetDashboard(ctx context.Context, campaignID, fromStr, toStr string, tzOffsetMin int, entities []string, granularity string) (*DashboardResponse, error) {
	_, sysOffMin, sysOffSec, _ := s.GetSystemTimezone(ctx)
	from, to := parseDateBounds(fromStr, toStr, sysOffMin)

	where := "ts >= ? AND ts <= ?"
	args := []any{from, to}
	if campaignID != "" && campaignID != "all" {
		where += " AND campaign_id = ?"
		args = append(args, campaignID)
	}

	sum := s.querySummary(ctx, campaignID, from, to)

	// Previous equal-length period summary for Dashboard Delta badges (+18% vs prev)
	span := to.Sub(from) + time.Second
	prevTo := from.Add(-time.Second)
	prevFrom := prevTo.Add(-span + time.Second)
	prevSum := s.querySummary(ctx, campaignID, prevFrom, prevTo)

	// Chart: supports auto/hourly/daily granularity with 8 metrics (clicks, unique, bots, proxies, conversions, cost, revenue, profit)
	spanHours := to.Sub(from).Hours()
	chartMode := "hourly"
	switch strings.ToLower(strings.TrimSpace(granularity)) {
	case "daily":
		if spanHours > 24 {
			chartMode = "daily"
		}
	case "hourly":
		if spanHours <= 7*24+2 {
			chartMode = "hourly"
		} else {
			chartMode = "daily"
		}
	default:
		if spanHours > 36 {
			chartMode = "daily"
		}
	}

	var chart []TrafficPoint
	chartArgs := append([]any{sysOffSec}, args...)
	if chartMode == "daily" {
		dayMap := map[string]*TrafficPoint{}
		getDay := func(k string) *TrafficPoint {
			pt, ok := dayMap[k]
			if !ok {
				pt = &TrafficPoint{}
				dayMap[k] = pt
			}
			return pt
		}
		rows, err := s.store.CH.Query(ctx, fmt.Sprintf(`
			SELECT
				toString(toDate(addSeconds(ts, ?))) AS d,
				count(),
				countIf(is_unique_campaign = 1),
				countIf(is_bot = 1),
				countIf(is_proxy = 1),
				sum(cost)
			FROM traxio.clicks
			WHERE %s
			GROUP BY d ORDER BY d
		`, where), chartArgs...)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var dStr string
				var clicks, uniq, bots, proxies uint64
				var cost float64
				if err := rows.Scan(&dStr, &clicks, &uniq, &bots, &proxies, &cost); err == nil {
					pt := getDay(dStr)
					pt.Clicks, pt.Unique, pt.Bots, pt.Proxies, pt.Cost = clicks, uniq, bots, proxies, cost
				}
			}
		}
		cRows, err := s.store.CH.Query(ctx, fmt.Sprintf(`
			SELECT
				toString(toDate(addSeconds(ts, ?))) AS d,
				count(),
				sumIf(payout, status IN ('sale', 'deposit'))
			FROM traxio.conversions FINAL
			WHERE %s
			GROUP BY d ORDER BY d
		`, where), chartArgs...)
		if err == nil {
			defer cRows.Close()
			for cRows.Next() {
				var dStr string
				var convs uint64
				var rev float64
				if err := cRows.Scan(&dStr, &convs, &rev); err == nil {
					pt := getDay(dStr)
					pt.Conversions, pt.Leads, pt.Revenue = convs, convs, rev
				}
			}
		}
		startLocal := from.Add(time.Duration(sysOffSec) * time.Second)
		endLocal := to.Add(time.Duration(sysOffSec) * time.Second)
		curDay := time.Date(startLocal.Year(), startLocal.Month(), startLocal.Day(), 0, 0, 0, 0, time.UTC)
		lastDay := time.Date(endLocal.Year(), endLocal.Month(), endLocal.Day(), 0, 0, 0, 0, time.UTC)
		for !curDay.After(lastDay) && len(chart) < 366 {
			iso := curDay.Format("2006-01-02")
			label := curDay.Format("02.01")
			if pt, ok := dayMap[iso]; ok {
				pt.Hour = label
				pt.Profit = pt.Revenue - pt.Cost
				chart = append(chart, *pt)
			} else {
				chart = append(chart, TrafficPoint{Hour: label})
			}
			curDay = curDay.AddDate(0, 0, 1)
		}
	} else if spanHours > 36 {
		// Multi-day hourly breakdown (2..7 days): bucket by YYYY-MM-DD HH
		hrMap := map[string]*TrafficPoint{}
		getHr := func(k string) *TrafficPoint {
			pt, ok := hrMap[k]
			if !ok {
				pt = &TrafficPoint{}
				hrMap[k] = pt
			}
			return pt
		}
		rows, err := s.store.CH.Query(ctx, fmt.Sprintf(`
			SELECT
				formatDateTime(addSeconds(ts, ?), '%%Y-%%m-%%d %%H') AS h,
				count(),
				countIf(is_unique_campaign = 1),
				countIf(is_bot = 1),
				countIf(is_proxy = 1),
				sum(cost)
			FROM traxio.clicks
			WHERE %s
			GROUP BY h ORDER BY h
		`, where), chartArgs...)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var hStr string
				var clicks, uniq, bots, proxies uint64
				var cost float64
				if err := rows.Scan(&hStr, &clicks, &uniq, &bots, &proxies, &cost); err == nil {
					pt := getHr(hStr)
					pt.Clicks, pt.Unique, pt.Bots, pt.Proxies, pt.Cost = clicks, uniq, bots, proxies, cost
				}
			}
		}
		cRows, err := s.store.CH.Query(ctx, fmt.Sprintf(`
			SELECT
				formatDateTime(addSeconds(ts, ?), '%%Y-%%m-%%d %%H') AS h,
				count(),
				sumIf(payout, status IN ('sale', 'deposit'))
			FROM traxio.conversions FINAL
			WHERE %s
			GROUP BY h ORDER BY h
		`, where), chartArgs...)
		if err == nil {
			defer cRows.Close()
			for cRows.Next() {
				var hStr string
				var convs uint64
				var rev float64
				if err := cRows.Scan(&hStr, &convs, &rev); err == nil {
					pt := getHr(hStr)
					pt.Conversions, pt.Leads, pt.Revenue = convs, convs, rev
				}
			}
		}
		startLocal := from.Add(time.Duration(sysOffSec) * time.Second)
		endLocal := to.Add(time.Duration(sysOffSec) * time.Second)
		curHr := time.Date(startLocal.Year(), startLocal.Month(), startLocal.Day(), 0, 0, 0, 0, time.UTC)
		lastHr := time.Date(endLocal.Year(), endLocal.Month(), endLocal.Day(), 23, 0, 0, 0, time.UTC)
		for !curHr.After(lastHr) && len(chart) < 192 {
			key := curHr.Format("2006-01-02 15")
			label := curHr.Format("02.01 15:00")
			if pt, ok := hrMap[key]; ok {
				pt.Hour = label
				pt.Profit = pt.Revenue - pt.Cost
				chart = append(chart, *pt)
			} else {
				chart = append(chart, TrafficPoint{Hour: label})
			}
			curHr = curHr.Add(time.Hour)
		}
	} else {
		chartMap := map[int]*TrafficPoint{}
		getH := func(h int) *TrafficPoint {
			pt, ok := chartMap[h]
			if !ok {
				pt = &TrafficPoint{}
				chartMap[h] = pt
			}
			return pt
		}
		rows, err := s.store.CH.Query(ctx, fmt.Sprintf(`
			SELECT
				toHour(addSeconds(ts, ?)) AS h,
				count(),
				countIf(is_unique_campaign = 1),
				countIf(is_bot = 1),
				countIf(is_proxy = 1),
				sum(cost)
			FROM traxio.clicks
			WHERE %s
			GROUP BY h ORDER BY h
		`, where), chartArgs...)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var h uint8
				var clicks, uniq, bots, proxies uint64
				var cost float64
				if err := rows.Scan(&h, &clicks, &uniq, &bots, &proxies, &cost); err == nil {
					pt := getH(int(h))
					pt.Clicks, pt.Unique, pt.Bots, pt.Proxies, pt.Cost = clicks, uniq, bots, proxies, cost
				}
			}
		}
		cRows, err := s.store.CH.Query(ctx, fmt.Sprintf(`
			SELECT
				toHour(addSeconds(ts, ?)) AS h,
				count(),
				sumIf(payout, status IN ('sale', 'deposit'))
			FROM traxio.conversions FINAL
			WHERE %s
			GROUP BY h ORDER BY h
		`, where), chartArgs...)
		if err == nil {
			defer cRows.Close()
			for cRows.Next() {
				var h uint8
				var convs uint64
				var rev float64
				if err := cRows.Scan(&h, &convs, &rev); err == nil {
					pt := getH(int(h))
					pt.Conversions, pt.Leads, pt.Revenue = convs, convs, rev
				}
			}
		}
		chart = make([]TrafficPoint, 0, 24)
		for h := 0; h < 24; h++ {
			if pt, ok := chartMap[h]; ok {
				pt.Hour = fmt.Sprintf("%02d:00", h)
				pt.Profit = pt.Revenue - pt.Cost
				chart = append(chart, *pt)
			} else {
				chart = append(chart, TrafficPoint{Hour: fmt.Sprintf("%02d:00", h)})
			}
		}
	}

	// Top Blocks
	topBlocks := map[string][]TopBlockRow{}
	if len(entities) == 0 {
		entities = []string{"campaigns", "landings", "offers", "sources"}
	}
	for _, ent := range entities {
		col, ok := allowedEntityCols[ent]
		if !ok {
			continue
		}
		qRows, err := s.store.CH.Query(ctx, fmt.Sprintf(`
			SELECT
				if(c.%s = '', '(пусто)', c.%s) AS grp,
				count() AS clicks,
				countIf(c.is_unique_campaign = 1) AS uniq,
				countIf(c.is_bot = 1) AS bots,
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
			GROUP BY grp
			ORDER BY clicks DESC
			LIMIT 12
		`, col, col, strings.ReplaceAll(where, "ts ", "c.ts ")), args...)
		list := []TopBlockRow{}
		if err == nil {
			for qRows.Next() {
				var r TopBlockRow
				if err := qRows.Scan(&r.Name, &r.Clicks, &r.Unique, &r.Bots, &r.Cost, &r.Conversions, &r.Revenue); err == nil {
					r.Profit = r.Revenue - r.Cost
					if r.Cost > 0 {
						r.ROI = (r.Profit / r.Cost) * 100
					}
					list = append(list, r)
				}
			}
			_ = qRows.Close()
		}
		topBlocks[ent] = list
	}

	// Recent Clicks
	recent, _ := s.GetRecentLogs(ctx, campaignID, "all", "", 30)

	return &DashboardResponse{
		Summary:      sum,
		PrevSummary:  &prevSum,
		ChartMode:    chartMode,
		Chart24h:     chart,
		TopBlocks:    topBlocks,
		RecentClicks: recent,
	}, nil
}

func (s *Service) GetRecentLogs(ctx context.Context, campaignID, verdict, search string, limit int) ([]models.ClickEvent, error) {
	items, _, err := s.GetLogsPaged(ctx, campaignID, verdict, search, "", "", nil, limit, 0)
	return items, err
}

func (s *Service) GetLogsPaged(ctx context.Context, campaignID, verdict, search, fromStr, toStr string, filters []ReportFilter, limit, offset int) ([]models.ClickEvent, uint64, error) {
	if limit <= 0 || limit > 500 {
		limit = 100
	}
	if offset < 0 {
		offset = 0
	}
	conds := []string{"1=1"}
	args := []any{}
	if fromStr != "" || toStr != "" {
		fromT, toT := s.ParseDateBoundsForSystemTZ(ctx, fromStr, toStr)
		conds = append(conds, "c.ts >= ? AND c.ts <= ?")
		args = append(args, fromT, toT)
	}
	if campaignID != "" && campaignID != "all" {
		conds = append(conds, "c.campaign_id = ?")
		args = append(args, campaignID)
	}
	if verdict == "allowed" {
		conds = append(conds, "c.verdict = 'allowed'")
	} else if verdict == "blocked" {
		conds = append(conds, "c.verdict != 'allowed'")
	}
	if strings.TrimSpace(search) != "" {
		like := "%" + strings.TrimSpace(search) + "%"
		conds = append(conds, "(c.click_id ILIKE ? OR c.ip ILIKE ? OR c.campaign_name ILIKE ? OR c.isp ILIKE ? OR c.country ILIKE ? OR c.sub_id_1 ILIKE ? OR c.sub_id_2 ILIKE ? OR c.sub_id_3 ILIKE ? OR c.sub_id_4 ILIKE ? OR c.sub_id_5 ILIKE ? OR c.keyword ILIKE ?)")
		args = append(args, like, like, like, like, like, like, like, like, like, like, like)
	}
	conds, args = appendReportFiltersSQL(conds, args, filters)

	sysLoc, _, _, _ := s.GetSystemTimezone(ctx)
	whereClause := strings.Join(conds, " AND ")

	var total uint64
	_ = s.store.CH.QueryRow(ctx, fmt.Sprintf(`SELECT count() FROM traxio.clicks AS c WHERE %s`, whereClause), args...).Scan(&total)

	queryArgs := append(append([]any{}, args...), limit, offset)
	rows, err := s.store.CH.Query(ctx, fmt.Sprintf(`
		SELECT
			c.click_id, c.ts, c.campaign_id, c.campaign_name, c.stream_id, c.stream_name,
			c.domain, c.source_name,
			c.ip, c.country, c.region, c.city, c.isp, c.mobile_operator, c.connection_type,
			c.device_type, c.device_model, c.os, c.os_version, c.browser, c.browser_version, c.language,
			c.user_agent, c.x_requested_with, c.referer, c.site,
			c.sub_id_1, c.sub_id_2, c.sub_id_3, c.sub_id_4, c.sub_id_5, c.keyword,
			c.is_bot, c.is_proxy,
			c.verdict, c.verdict_reason, c.destination, c.cost, c.latency_ms, c.raw_request,
			toUInt64(ifNull(cv.conv_cnt, 0)) AS conversions,
			ifNull(cv.rev_conf, 0) AS revenue,
			ifNull(cv.conv_status, '') AS conv_status
		FROM traxio.clicks AS c
		LEFT JOIN (
			SELECT
				click_id,
				countIf(status IN ('lead','sale','approved','confirmed','deposit')) AS conv_cnt,
				sumIf(payout, status IN ('sale','approved','confirmed','deposit')) AS rev_conf,
				anyLast(status) AS conv_status
			FROM traxio.conversions
			GROUP BY click_id
		) AS cv ON c.click_id = cv.click_id
		WHERE %s
		ORDER BY c.ts DESC
		LIMIT ? OFFSET ?
	`, whereClause), queryArgs...)
	if err != nil {
		return []models.ClickEvent{}, total, err
	}
	defer rows.Close()

	out := []models.ClickEvent{}
	for rows.Next() {
		var ev models.ClickEvent
		if err := rows.Scan(
			&ev.ClickID, &ev.Timestamp, &ev.CampaignID, &ev.Campaign, &ev.StreamID, &ev.Stream,
			&ev.Domain, &ev.SourceName,
			&ev.IP, &ev.Country, &ev.Region, &ev.City, &ev.ISP, &ev.MobileOperator, &ev.ConnectionType,
			&ev.DeviceType, &ev.DeviceModel, &ev.OS, &ev.OSVersion, &ev.Browser, &ev.BrowserVersion, &ev.Language,
			&ev.UserAgent, &ev.XRequestedWith, &ev.Referer, &ev.Site,
			&ev.SubID1, &ev.SubID2, &ev.SubID3, &ev.SubID4, &ev.SubID5, &ev.Keyword,
			&ev.IsBot, &ev.IsProxy,
			&ev.Verdict, &ev.VerdictReason, &ev.Destination, &ev.Cost, &ev.LatencyMs, &ev.RawRequest,
			&ev.Conversions, &ev.Revenue, &ev.ConversionStatus,
		); err == nil {
			ev.Timestamp = ev.Timestamp.In(sysLoc)
			ev.TimeStr = ev.Timestamp.Format("15:04:05")
			out = append(out, ev)
		}
	}
	return out, total, nil
}

type ReportFilter struct {
	Field   string   `json:"field"`
	Op      string   `json:"op"` // eq | neq | contains | not_contains
	Value   string   `json:"value"`
	Aliases []string `json:"-"` // Optional bilingual aliases (EN + RU) expanded by GeoIndex
}

type ReportRow struct {
	Group       string  `json:"group"`
	Clicks      uint64  `json:"clicks"`
	Unique      uint64  `json:"unique"`
	Bots        uint64  `json:"bots"`
	BotsPercent float64 `json:"botsPercent"`
	Proxies     uint64  `json:"proxies"`
	LPCTR       float64 `json:"lpCtr"`
	Leads       uint64  `json:"leads"`
	CR          float64 `json:"cr"`
	UCR         float64 `json:"ucr"`
	EPC         float64 `json:"epc"`
	EPU         float64 `json:"epu"`
	ECPM        float64 `json:"ecpm"`
	Cost        float64 `json:"cost"`
	Revenue     float64 `json:"revenue"`
	Profit      float64 `json:"profit"`
	ROI         float64 `json:"roi"`
}

var reportGroupCols = map[string]string{
	"Кампания":           "campaign_name",
	"Страна":             "country",
	"Регион":             "region",
	"Город":              "city",
	"Поток":              "stream_name",
	"Оффер":              "offer_name",
	"Лендинг":            "landing_name",
	"Домен":              "domain",
	"Источник":           "source_name",
	"Устройство":         "device_type",
	"Модель телефона":    "device_model",
	"Тип соединения":     "connection_type",
	"Провайдер / ISP":    "isp",
	"Мобильный оператор": "mobile_operator",
	"Язык":               "language",
	"Sub ID 1":           "sub_id_1",
	"Sub ID 2":           "sub_id_2",
	"Sub ID 3":           "sub_id_3",
	"Sub ID 4":           "sub_id_4",
	"Sub ID 5":           "sub_id_5",
	"Keyword":            "keyword",
	"Браузер":            "browser",
	"Версия браузера":    "browser_version",
	"ОС":                 "os",
	"Версия ОС":          "os_version",
	"Вердикт":            "verdict",
}

func appendReportFiltersSQL(conds []string, args []any, filters []ReportFilter) ([]string, []any) {
	for _, flt := range filters {
		val := strings.TrimSpace(flt.Value)
		if val == "" && flt.Field != "Бот" && flt.Field != "Прокси / VPN" {
			continue
		}
		if flt.Field == "Бот" {
			want := val == "1" || strings.EqualFold(val, "да") || strings.EqualFold(val, "true")
			if flt.Op == "neq" {
				want = !want
			}
			if want {
				conds = append(conds, "c.is_bot = 1")
			} else {
				conds = append(conds, "c.is_bot = 0")
			}
			continue
		}
		if flt.Field == "Прокси / VPN" {
			want := val == "1" || strings.EqualFold(val, "да") || strings.EqualFold(val, "true")
			if flt.Op == "neq" {
				want = !want
			}
			if want {
				conds = append(conds, "c.is_proxy = 1")
			} else {
				conds = append(conds, "c.is_proxy = 0")
			}
			continue
		}
		colName, ok := reportGroupCols[flt.Field]
		if !ok {
			continue
		}
		aliases := flt.Aliases
		if len(aliases) == 0 {
			aliases = []string{strings.ToLower(val)}
		}
		switch flt.Op {
		case "neq":
			if len(aliases) > 1 {
				ph := make([]string, len(aliases))
				for i, a := range aliases {
					ph[i] = "?"
					args = append(args, a)
				}
				conds = append(conds, fmt.Sprintf("lower(c.%s) NOT IN (%s)", colName, strings.Join(ph, ",")))
			} else {
				conds = append(conds, fmt.Sprintf("lower(c.%s) != lower(?)", colName))
				args = append(args, val)
			}
		case "contains":
			if len(aliases) > 1 {
				orParts := make([]string, len(aliases))
				for i, a := range aliases {
					orParts[i] = fmt.Sprintf("c.%s ILIKE ?", colName)
					args = append(args, "%"+a+"%")
				}
				conds = append(conds, "("+strings.Join(orParts, " OR ")+")")
			} else {
				conds = append(conds, fmt.Sprintf("c.%s ILIKE ?", colName))
				args = append(args, "%"+val+"%")
			}
		case "not_contains":
			if len(aliases) > 1 {
				andParts := make([]string, len(aliases))
				for i, a := range aliases {
					andParts[i] = fmt.Sprintf("NOT (c.%s ILIKE ?)", colName)
					args = append(args, "%"+a+"%")
				}
				conds = append(conds, "("+strings.Join(andParts, " AND ")+")")
			} else {
				conds = append(conds, fmt.Sprintf("NOT (c.%s ILIKE ?)", colName))
				args = append(args, "%"+val+"%")
			}
		default: // eq
			if len(aliases) > 1 {
				ph := make([]string, len(aliases))
				for i, a := range aliases {
					ph[i] = "?"
					args = append(args, a)
				}
				conds = append(conds, fmt.Sprintf("lower(c.%s) IN (%s)", colName, strings.Join(ph, ",")))
			} else {
				conds = append(conds, fmt.Sprintf("lower(c.%s) = lower(?)", colName))
				args = append(args, val)
			}
		}
	}
	return conds, args
}

func (s *Service) QueryReport(ctx context.Context, g1, g2, g3, fromStr, toStr string, tzOffsetMin int, filters []ReportFilter) ([]ReportRow, int64, error) {
	start := time.Now()
	_, sysOffMin, _, _ := s.GetSystemTimezone(ctx)
	from, to := parseDateBounds(fromStr, toStr, sysOffMin)

	cols := []string{}
	for _, g := range []string{g1, g2, g3} {
		switch g {
		case "День":
			cols = append(cols, fmt.Sprintf("formatDateTime(toDateTime(c.ts) + INTERVAL %d MINUTE, '%%Y-%%m-%%d')", sysOffMin))
			continue
		case "Час":
			cols = append(cols, fmt.Sprintf("formatDateTime(toDateTime(c.ts) + INTERVAL %d MINUTE, '%%Y-%%m-%%d %%H:00')", sysOffMin))
			continue
		case "Месяц":
			cols = append(cols, fmt.Sprintf("formatDateTime(toDateTime(c.ts) + INTERVAL %d MINUTE, '%%Y-%%m')", sysOffMin))
			continue
		case "День недели":
			cols = append(cols, fmt.Sprintf("transform(toDayOfWeek(toDateTime(c.ts) + INTERVAL %d MINUTE), [1,2,3,4,5,6,7], ['Понедельник','Вторник','Среда','Четверг','Пятница','Суббота','Воскресенье'], '—')", sysOffMin))
			continue
		case "Прокси / VPN":
			cols = append(cols, "if(c.is_proxy = 1, 'VPN / Прокси', 'Обычный трафик')")
			continue
		case "Бот":
			cols = append(cols, "if(c.is_bot = 1, 'Бот', 'Человек')")
			continue
		}
		if c, ok := reportGroupCols[g]; ok {
			cols = append(cols, fmt.Sprintf("if(c.%s = '', '—', c.%s)", c, c))
		}
	}
	if len(cols) == 0 {
		cols = []string{"c.campaign_name"}
	}
	groupExpr := "concatWithSeparator(' → ', " + strings.Join(cols, ", ") + ")"

	conds := []string{"c.ts >= ? AND c.ts <= ?"}
	args := []any{from, to}
	conds, args = appendReportFiltersSQL(conds, args, filters)
	whereClause := strings.Join(conds, " AND ")

	orderExpr := "clicks DESC"
	rowLimit := 500
	if (g1 == "День" || g1 == "Час" || g1 == "Месяц") && (g2 == "" || g2 == "Нет") && (g3 == "" || g3 == "Нет") {
		orderExpr = "grp ASC"
		rowLimit = 1000
	}

	rows, err := s.store.CH.Query(ctx, fmt.Sprintf(`
		SELECT
			%s AS grp,
			count() AS clicks,
			countIf(c.is_unique_campaign = 1) AS uniq,
			countIf(c.is_bot = 1) AS bots,
			countIf(c.is_proxy = 1) AS proxies,
			countIf(c.lp_viewed = 1) AS lp_views,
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
		GROUP BY grp
		ORDER BY %s
		LIMIT %d
	`, groupExpr, whereClause, orderExpr, rowLimit), args...)
	if err != nil {
		return []ReportRow{}, time.Since(start).Milliseconds(), err
	}
	defer rows.Close()

	out := []ReportRow{}
	for rows.Next() {
		var r ReportRow
		var lpViews uint64
		if err := rows.Scan(&r.Group, &r.Clicks, &r.Unique, &r.Bots, &r.Proxies, &lpViews, &r.Cost, &r.Leads, &r.Revenue); err == nil {
			if r.Clicks > 0 {
				r.BotsPercent = (float64(r.Bots) / float64(r.Clicks)) * 100
				r.CR = (float64(r.Leads) / float64(r.Clicks)) * 100
				r.EPC = r.Revenue / float64(r.Clicks)
				r.ECPM = (r.Revenue / float64(r.Clicks)) * 1000
			}
			if r.Unique > 0 {
				r.UCR = (float64(r.Leads) / float64(r.Unique)) * 100
				r.EPU = r.Revenue / float64(r.Unique)
			}
			r.Profit = r.Revenue - r.Cost
			if r.Cost > 0 {
				r.ROI = (r.Profit / r.Cost) * 100
			}
			out = append(out, r)
		}
	}
	return out, time.Since(start).Milliseconds(), nil
}
