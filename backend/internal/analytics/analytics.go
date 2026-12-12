package analytics

import (
	"context"
	"fmt"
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
	Hour   string `json:"hour"`
	Clicks uint64 `json:"clicks"`
	Bots   uint64 `json:"bots"`
	Leads  uint64 `json:"leads"`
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

func (s *Service) GetDashboard(ctx context.Context, campaignID, fromStr, toStr string, tzOffsetMin int, entities []string) (*DashboardResponse, error) {
	from, to := parseDateBounds(fromStr, toStr, tzOffsetMin)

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

	// LP Clicks
	_ = s.store.CH.QueryRow(ctx, fmt.Sprintf(`
		SELECT count() FROM traxio.lp_clicks WHERE %s
	`, where), args...).Scan(&sum.LPClicks)

	// Conversions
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

	// Hourly Chart
	chartMap := map[int]TrafficPoint{}
	rows, err := s.store.CH.Query(ctx, fmt.Sprintf(`
		SELECT toHour(ts) AS h, count(), countIf(is_bot = 1)
		FROM traxio.clicks
		WHERE %s
		GROUP BY h ORDER BY h
	`, where), args...)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var h uint8
			var clicks, bots uint64
			if err := rows.Scan(&h, &clicks, &bots); err == nil {
				chartMap[int(h)] = TrafficPoint{
					Hour:   fmt.Sprintf("%02d:00", h),
					Clicks: clicks,
					Bots:   bots,
				}
			}
		}
	}
	chart := make([]TrafficPoint, 0, 24)
	for h := 0; h < 24; h++ {
		if pt, ok := chartMap[h]; ok {
			chart = append(chart, pt)
		} else {
			chart = append(chart, TrafficPoint{Hour: fmt.Sprintf("%02d:00", h)})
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
				if(%s = '', '(пусто)', %s) AS grp,
				count() AS clicks,
				countIf(is_unique_campaign = 1) AS uniq,
				countIf(is_bot = 1) AS bots,
				sum(cost) AS cost
			FROM traxio.clicks
			WHERE %s
			GROUP BY grp
			ORDER BY clicks DESC
			LIMIT 8
		`, col, col, where), args...)
		list := []TopBlockRow{}
		if err == nil {
			for qRows.Next() {
				var r TopBlockRow
				if err := qRows.Scan(&r.Name, &r.Clicks, &r.Unique, &r.Bots, &r.Cost); err == nil {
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
		Chart24h:     chart,
		TopBlocks:    topBlocks,
		RecentClicks: recent,
	}, nil
}

func (s *Service) GetRecentLogs(ctx context.Context, campaignID, verdict, search string, limit int) ([]models.ClickEvent, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	conds := []string{"1=1"}
	args := []any{}
	if campaignID != "" && campaignID != "all" {
		conds = append(conds, "campaign_id = ?")
		args = append(args, campaignID)
	}
	if verdict == "allowed" {
		conds = append(conds, "verdict = 'allowed'")
	} else if verdict == "blocked" {
		conds = append(conds, "verdict != 'allowed'")
	}
	if strings.TrimSpace(search) != "" {
		like := "%" + strings.TrimSpace(search) + "%"
		conds = append(conds, "(ip ILIKE ? OR campaign_name ILIKE ? OR isp ILIKE ? OR country ILIKE ?)")
		args = append(args, like, like, like, like)
	}
	args = append(args, limit)

	rows, err := s.store.CH.Query(ctx, fmt.Sprintf(`
		SELECT
			click_id, ts, campaign_id, campaign_name, stream_id, stream_name,
			domain, source_name,
			ip, country, region, city, isp, mobile_operator, connection_type,
			device_type, device_model, os, browser, language,
			user_agent, x_requested_with, referer, sub_id_1, verdict, verdict_reason, destination, latency_ms
		FROM traxio.clicks
		WHERE %s
		ORDER BY ts DESC
		LIMIT ?
	`, strings.Join(conds, " AND ")), args...)
	if err != nil {
		return []models.ClickEvent{}, err
	}
	defer rows.Close()

	out := []models.ClickEvent{}
	for rows.Next() {
		var ev models.ClickEvent
		if err := rows.Scan(
			&ev.ClickID, &ev.Timestamp, &ev.CampaignID, &ev.Campaign, &ev.StreamID, &ev.Stream,
			&ev.Domain, &ev.SourceName,
			&ev.IP, &ev.Country, &ev.Region, &ev.City, &ev.ISP, &ev.MobileOperator, &ev.ConnectionType,
			&ev.DeviceType, &ev.DeviceModel, &ev.OS, &ev.Browser, &ev.Language,
			&ev.UserAgent, &ev.XRequestedWith, &ev.Referer, &ev.SubID1, &ev.Verdict, &ev.VerdictReason, &ev.Destination, &ev.LatencyMs,
		); err == nil {
			ev.TimeStr = ev.Timestamp.Format("15:04:05")
			out = append(out, ev)
		}
	}
	return out, nil
}

type ReportRow struct {
	Group       string  `json:"group"`
	Clicks      uint64  `json:"clicks"`
	Unique      uint64  `json:"unique"`
	BotsPercent float64 `json:"botsPercent"`
	LPCTR       float64 `json:"lpCtr"`
	Leads       uint64  `json:"leads"`
	CR          float64 `json:"cr"`
	EPC         float64 `json:"epc"`
	Cost        float64 `json:"cost"`
	Revenue     float64 `json:"revenue"`
	Profit      float64 `json:"profit"`
	ROI         float64 `json:"roi"`
}

var reportGroupCols = map[string]string{
	"Кампания":        "campaign_name",
	"Страна":          "country",
	"Поток":           "stream_name",
	"Оффер":           "offer_name",
	"Лендинг":         "landing_name",
	"Устройство":         "device_type",
	"Модель телефона":    "device_model",
	"Провайдер / ISP":    "isp",
	"Мобильный оператор": "mobile_operator",
	"Sub ID 1":           "sub_id_1",
	"Браузер":         "browser",
	"ОС":              "os",
}

func (s *Service) QueryReport(ctx context.Context, g1, g2, g3, fromStr, toStr string, tzOffsetMin int) ([]ReportRow, int64, error) {
	start := time.Now()
	from, to := parseDateBounds(fromStr, toStr, tzOffsetMin)

	cols := []string{}
	for _, g := range []string{g1, g2, g3} {
		if c, ok := reportGroupCols[g]; ok {
			cols = append(cols, fmt.Sprintf("if(%s = '', '—', %s)", c, c))
		}
	}
	if len(cols) == 0 {
		cols = []string{"campaign_name"}
	}
	groupExpr := "concatWithSeparator(' → ', " + strings.Join(cols, ", ") + ")"

	rows, err := s.store.CH.Query(ctx, fmt.Sprintf(`
		SELECT
			%s AS grp,
			count() AS clicks,
			countIf(is_unique_campaign = 1) AS uniq,
			countIf(is_bot = 1) AS bots,
			countIf(lp_viewed = 1) AS lp_views,
			sum(cost) AS cost
		FROM traxio.clicks
		WHERE ts >= ? AND ts <= ?
		GROUP BY grp
		ORDER BY clicks DESC
		LIMIT 200
	`, groupExpr), from, to)
	if err != nil {
		return []ReportRow{}, time.Since(start).Milliseconds(), err
	}
	defer rows.Close()

	out := []ReportRow{}
	for rows.Next() {
		var r ReportRow
		var bots, lpViews uint64
		if err := rows.Scan(&r.Group, &r.Clicks, &r.Unique, &bots, &lpViews, &r.Cost); err == nil {
			if r.Clicks > 0 {
				r.BotsPercent = (float64(bots) / float64(r.Clicks)) * 100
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
