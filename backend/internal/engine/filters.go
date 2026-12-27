package engine

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/redis/go-redis/v9"

	"traxio/internal/models"
)

type EvalInput struct {
	Detected         DetectedContext
	Query            url.Values
	Campaign         *models.Campaign
	CampaignID       string
	StreamID         string
	IsUniqueCampaign bool
	IsUniqueStream   bool
	IsUniqueGlobal   bool
	GeoIndex         *GeoIndex
	TZOffsetMin      int
}

func EvaluateStreamFilters(ctx context.Context, rdb *redis.Client, stream models.Stream, in EvalInput) (bool, string) {
	ok, reason, _ := EvaluateStreamFiltersDetailed(ctx, rdb, stream, in)
	return ok, reason
}

// EvaluateStreamFiltersDetailed evaluates stream filters and also returns matchedKey:
// the specific filter key ("bot", "proxy", "sub_id_1", etc.) responsible for matching the stream.
func EvaluateStreamFiltersDetailed(ctx context.Context, rdb *redis.Client, stream models.Stream, in EvalInput) (bool, string, string) {
	if len(stream.Filters) == 0 {
		return true, "Поток без фильтров", ""
	}

	isOR := strings.ToUpper(stream.FilterRelation) == "OR"
	hasBotFilter := false
	hasProxyFilter := false

	for _, f := range stream.Filters {
		matched := evalSingleFilter(ctx, rdb, f, in)
		if f.Mode == "reject" {
			matched = !matched
		}

		if isOR && matched {
			return true, fmt.Sprintf("Сработал фильтр «%s»", f.Label), f.Key
		}
		if !isOR && !matched {
			return false, fmt.Sprintf("Не пройден фильтр «%s»", f.Label), ""
		}
		if f.Mode != "reject" {
			if f.Key == "bot" || f.Key == "spy_tools" {
				hasBotFilter = true
			} else if f.Key == "proxy" {
				hasProxyFilter = true
			}
		}
	}

	if isOR {
		return false, "Ни один фильтр (ИЛИ) не сработал", ""
	}
	matchedKey := ""
	if hasBotFilter {
		matchedKey = "bot"
	} else if hasProxyFilter {
		matchedKey = "proxy"
	}
	return true, fmt.Sprintf("Все %d фильтров пройдены", len(stream.Filters)), matchedKey
}

func evalSingleFilter(ctx context.Context, rdb *redis.Client, f models.StreamFilter, in EvalInput) bool {
	d := in.Detected
	switch f.Key {
	case "bot":
		return d.IsBot
	case "proxy":
		return d.IsProxy
	case "spy_tools":
		return d.IsSpyTool
	case "geo_lang_mismatch":
		return d.GeoLangMismatch
	case "http_header":
		return matchHTTPHeaderRules(d.Headers, f.Value)
	case "empty_referrer":
		return d.IsEmptyReferer
	case "country":
		return matchList(d.Country, f.Tags, f.Value)
	case "region":
		return matchGeoList(in.GeoIndex, "region", d.Region, f.Tags, f.Value)
	case "city":
		return matchGeoList(in.GeoIndex, "city", d.City, f.Tags, f.Value)
	case "language":
		return matchList(d.Language, f.Tags, f.Value)
	case "device_type":
		return matchList(d.DeviceType, f.Tags, f.Value)
	case "device_model":
		return matchDeviceModelList(d.DeviceModel, f.Tags, f.Value)
	case "os":
		return matchList(d.OS, f.Tags, f.Value)
	case "os_version":
		return matchVersionRule(d.OSVersion, f.Value)
	case "browser":
		return matchList(d.Browser, f.Tags, f.Value)
	case "browser_version":
		return matchVersionRule(d.BrowserVersion, f.Value)
	case "isp":
		return matchListContains(d.ISP, f.Tags, f.Value)
	case "operator":
		// Match both normalized carrier name (e.g. Beeline) AND raw ASN/ISP org (e.g. PVimpelCom)
		if matchListContains(d.MobileOperator, f.Tags, f.Value) {
			return true
		}
		if d.ISP != UnknownValue && matchListContains(d.ISP, f.Tags, f.Value) {
			return true
		}
		return false
	case "x_requested_with":
		return matchPatternList(d.XRequestedWith, f.Value)
	case "connection_type":
		return matchList(d.ConnectionType, f.Tags, f.Value)
	case "ip":
		return matchIPList(d.IP, f.Value)
	case "user_agent":
		return matchPatternList(d.UserAgent, f.Value)
	case "referrer":
		return matchPatternList(d.Referer, f.Value)
	case "sub_id_1":
		return matchPatternList(resolveCampaignParam(in.Campaign, in.Query, "sub_id_1", "", "sub_id_1", "sub1", "s1"), f.Value)
	case "sub_id_2":
		return matchPatternList(resolveCampaignParam(in.Campaign, in.Query, "sub_id_2", "", "sub_id_2", "sub2", "s2"), f.Value)
	case "sub_id_3":
		return matchPatternList(resolveCampaignParam(in.Campaign, in.Query, "sub_id_3", "", "sub_id_3", "sub3", "s3"), f.Value)
	case "sub_id_4":
		return matchPatternList(resolveCampaignParam(in.Campaign, in.Query, "sub_id_4", "", "sub_id_4", "sub4", "s4"), f.Value)
	case "sub_id_5":
		return matchPatternList(resolveCampaignParam(in.Campaign, in.Query, "sub_id_5", "", "sub_id_5", "sub5", "s5"), f.Value)
	case "keyword":
		return matchPatternList(resolveCampaignParam(in.Campaign, in.Query, "keyword", "", "keyword", "kw"), f.Value)
	case "parameter":
		return matchCustomParameter(in.Query, f.Value)
	case "uniqueness":
		switch f.Value {
		case "stream":
			return in.IsUniqueStream
		case "global":
			return in.IsUniqueGlobal
		default:
			return in.IsUniqueCampaign
		}
	case "limit":
		return checkClickLimit(ctx, rdb, in.StreamID, f.Value)
	case "schedule":
		return checkSchedule(f.Value, in.TZOffsetMin)
	default:
		return true
	}
}

func matchGeoList(idx *GeoIndex, kind, actual string, tags []string, fallbackVal string) bool {
	candidates := tags
	if len(candidates) == 0 && strings.TrimSpace(fallbackVal) != "" {
		for _, p := range strings.Split(fallbackVal, ",") {
			if t := strings.TrimSpace(p); t != "" {
				candidates = append(candidates, t)
			}
		}
	}
	if len(candidates) == 0 {
		return true
	}
	for _, c := range candidates {
		if idx != nil {
			if idx.MatchGeo(kind, actual, c) {
				return true
			}
		} else if strings.EqualFold(strings.TrimSpace(c), strings.TrimSpace(actual)) {
			return true
		}
	}
	return false
}

// matchDeviceModelList matches device models smartly:
// 1. Exact match (case-insensitive)
// 2. SKU -> Marketing Name resolution via Google Play DeviceModelDB (so old filters like "SM-A065F" still match "Samsung Galaxy A06")
// 3. Substring match for >= 3 chars (so "Samsung Galaxy A55" matches "Samsung Galaxy A55 5G")
func matchDeviceModelList(actual string, tags []string, fallbackVal string) bool {
	candidates := tags
	if len(candidates) == 0 && strings.TrimSpace(fallbackVal) != "" {
		for _, p := range strings.Split(fallbackVal, ",") {
			if t := strings.TrimSpace(p); t != "" {
				candidates = append(candidates, t)
			}
		}
	}
	if len(candidates) == 0 {
		return true
	}
	act := strings.ToLower(strings.TrimSpace(actual))
	if act == "" || act == strings.ToLower(UnknownValue) {
		for _, c := range candidates {
			if strings.EqualFold(strings.TrimSpace(c), UnknownValue) {
				return true
			}
		}
		return false
	}
	for _, c := range candidates {
		cl := strings.ToLower(strings.TrimSpace(c))
		if cl == "" {
			continue
		}
		if act == cl {
			return true
		}
		if mapped := LookupGlobalDeviceModel(c); mapped != "" {
			ml := strings.ToLower(strings.TrimSpace(mapped))
			if act == ml || (len(ml) >= 3 && strings.Contains(act, ml)) {
				return true
			}
		}
		if len(cl) >= 3 && strings.Contains(act, cl) {
			return true
		}
		// Support slash-separated aliases like "Xiaomi / Redmi"
		if strings.Contains(cl, "/") {
			for _, sub := range strings.Split(cl, "/") {
				sub = strings.TrimSpace(sub)
				if len(sub) >= 3 && strings.Contains(act, sub) {
					return true
				}
			}
		}
	}
	return false
}

func matchList(actual string, tags []string, fallbackVal string) bool {
	candidates := tags
	if len(candidates) == 0 && strings.TrimSpace(fallbackVal) != "" {
		for _, p := range strings.Split(fallbackVal, ",") {
			if t := strings.TrimSpace(p); t != "" {
				candidates = append(candidates, t)
			}
		}
	}
	if len(candidates) == 0 {
		return true
	}
	actualLower := strings.ToLower(strings.TrimSpace(actual))
	for _, c := range candidates {
		if strings.ToLower(strings.TrimSpace(c)) == actualLower {
			return true
		}
	}
	return false
}

func matchListContains(actual string, tags []string, fallbackVal string) bool {
	candidates := tags
	if len(candidates) == 0 && strings.TrimSpace(fallbackVal) != "" {
		for _, p := range strings.Split(fallbackVal, ",") {
			if t := strings.TrimSpace(p); t != "" {
				candidates = append(candidates, t)
			}
		}
	}
	actualLower := strings.ToLower(strings.TrimSpace(actual))
	for _, c := range candidates {
		cl := strings.ToLower(strings.TrimSpace(c))
		if cl == actualLower || (cl != UnknownValue && strings.Contains(actualLower, cl)) {
			return true
		}
	}
	return false
}

func matchIPList(ipStr, rawList string) bool {
	ip := net.ParseIP(ipStr)
	if ip == nil {
		return false
	}
	for _, token := range strings.Split(rawList, ",") {
		t := strings.TrimSpace(token)
		if t == "" {
			continue
		}
		if strings.Contains(t, "/") {
			if _, ipNet, err := net.ParseCIDR(t); err == nil && ipNet.Contains(ip) {
				return true
			}
		} else if other := net.ParseIP(t); other != nil && other.Equal(ip) {
			return true
		}
	}
	return false
}

func matchPatternList(actual, rawPatterns string) bool {
	actualTrim := strings.TrimSpace(actual)
	for _, part := range strings.Split(rawPatterns, ",") {
		p := strings.TrimSpace(part)
		if p == "" {
			continue
		}
		if p == "@empty" {
			if actualTrim == "" {
				return true
			}
			continue
		}
		if strings.HasPrefix(p, "/") && len(p) > 2 {
			// Support /regex/ and /regex/i
			var pattern string
			if strings.HasSuffix(p, "/i") && len(p) > 3 {
				pattern = "(?i)" + p[1:len(p)-2]
			} else if strings.HasSuffix(p, "/") {
				pattern = p[1 : len(p)-1]
			}
			if pattern != "" {
				if re, err := regexp.Compile(pattern); err == nil && re.MatchString(actualTrim) {
					return true
				}
				continue
			}
		}
		if strings.Contains(p, "*") {
			escaped := regexp.QuoteMeta(p)
			regexStr := "^" + strings.ReplaceAll(escaped, `\*`, ".*") + "$"
			if re, err := regexp.Compile("(?i)" + regexStr); err == nil && re.MatchString(actualTrim) {
				return true
			}
			continue
		}
		if strings.EqualFold(actualTrim, p) {
			return true
		}
	}
	return false
}

func firstQueryParam(q url.Values, keys ...string) string {
	for _, k := range keys {
		if v := strings.TrimSpace(q.Get(k)); v != "" {
			return v
		}
	}
	return ""
}

func resolveCampaignParam(camp *models.Campaign, q url.Values, slotKey string, defaultVal string, fallbackKeys ...string) string {
	if camp != nil {
		for _, p := range camp.Parameters {
			if p.Key == slotKey && strings.TrimSpace(p.Param) != "" {
				paramName := strings.TrimSpace(p.Param)
				if v := strings.TrimSpace(q.Get(paramName)); v != "" {
					return v
				}
				// Case-insensitive query key fallback
				for qk, qv := range q {
					if strings.EqualFold(qk, paramName) && len(qv) > 0 && strings.TrimSpace(qv[0]) != "" {
						return strings.TrimSpace(qv[0])
					}
				}
				ph := strings.TrimSpace(p.Placeholder)
				if ph != "" && !(strings.HasPrefix(ph, "{") && strings.HasSuffix(ph, "}")) {
					return ph
				}
			}
		}
	}
	if v := firstQueryParam(q, fallbackKeys...); v != "" {
		return v
	}
	return defaultVal
}

func matchCustomParameter(q url.Values, raw string) bool {
	for _, expr := range strings.Split(raw, ",") {
		e := strings.TrimSpace(expr)
		if e == "" {
			continue
		}
		if strings.Contains(e, "!=") {
			parts := strings.SplitN(e, "!=", 2)
			val := q.Get(strings.TrimSpace(parts[0]))
			if !matchPatternList(val, strings.TrimSpace(parts[1])) {
				return true
			}
		} else if strings.Contains(e, "=") {
			parts := strings.SplitN(e, "=", 2)
			val := q.Get(strings.TrimSpace(parts[0]))
			if matchPatternList(val, strings.TrimSpace(parts[1])) {
				return true
			}
		} else if q.Has(e) {
			return true
		}
	}
	return false
}

func checkClickLimit(ctx context.Context, rdb *redis.Client, streamID, raw string) bool {
	if rdb == nil || strings.TrimSpace(raw) == "" {
		return true
	}
	fields := strings.Fields(raw)
	if len(fields) == 0 {
		return true
	}
	limit, err := strconv.ParseInt(fields[0], 10, 64)
	if err != nil || limit <= 0 {
		return true
	}
	now := time.Now().UTC()
	key := fmt.Sprintf("traxio:cap:%s:%s", streamID, now.Format("2006-01-02"))
	if strings.Contains(strings.ToLower(raw), "час") || strings.Contains(strings.ToLower(raw), "hour") {
		key = fmt.Sprintf("traxio:cap:%s:%s", streamID, now.Format("2006-01-02-15"))
	}
	cur, err := rdb.Get(ctx, key).Int64()
	if err != nil {
		return true
	}
	return cur < limit
}

var weekdayAliases = map[string]time.Weekday{
	"пн": time.Monday, "пон": time.Monday, "понедельник": time.Monday, "mon": time.Monday, "monday": time.Monday,
	"вт": time.Tuesday, "вто": time.Tuesday, "вторник": time.Tuesday, "tue": time.Tuesday, "tues": time.Tuesday, "tuesday": time.Tuesday,
	"ср": time.Wednesday, "сре": time.Wednesday, "среда": time.Wednesday, "wed": time.Wednesday, "wednesday": time.Wednesday,
	"чт": time.Thursday, "чет": time.Thursday, "четверг": time.Thursday, "thu": time.Thursday, "thur": time.Thursday, "thurs": time.Thursday, "thursday": time.Thursday,
	"пт": time.Friday, "пят": time.Friday, "пятница": time.Friday, "fri": time.Friday, "friday": time.Friday,
	"сб": time.Saturday, "суб": time.Saturday, "суббота": time.Saturday, "sat": time.Saturday, "saturday": time.Saturday,
	"вс": time.Sunday, "вос": time.Sunday, "воскресенье": time.Sunday, "sun": time.Sunday, "sunday": time.Sunday,
}

var (
	reScheduleTime  = regexp.MustCompile(`(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})`)
	reScheduleToken = regexp.MustCompile(`(?i)[а-яёa-z]+(?:\s*[-–]\s*[а-яёa-z]+)?`)
)

func parseScheduleWeekdays(raw string) (map[time.Weekday]bool, bool) {
	allowed := map[time.Weekday]bool{}
	foundAny := false
	for _, tok := range reScheduleToken.FindAllString(strings.ToLower(raw), -1) {
		if idx := strings.IndexAny(tok, "-–"); idx > 0 {
			left := strings.TrimSpace(tok[:idx])
			right := strings.TrimSpace(strings.TrimLeft(tok[idx:], "-–"))
			d1, ok1 := weekdayAliases[left]
			d2, ok2 := weekdayAliases[right]
			if ok1 && ok2 {
				foundAny = true
				cur := d1
				for i := 0; i < 7; i++ {
					allowed[cur] = true
					if cur == d2 {
						break
					}
					cur = (cur + 1) % 7
				}
				continue
			}
		}
		if d, ok := weekdayAliases[strings.TrimSpace(tok)]; ok {
			foundAny = true
			allowed[d] = true
		}
	}
	return allowed, foundAny
}

func checkSchedule(raw string, tzOffsetMin int) bool {
	// Supports optional weekdays (e.g. "Пн-Пт", "Пн,Ср,Пт", "Mon-Fri", "Сб,Вс")
	// and/or HH:MM-HH:MM time window in system timezone (including overnight ranges like 22:00-06:00).
	now := time.Now().UTC().Add(time.Duration(tzOffsetMin) * time.Minute)

	if allowedDays, hasDays := parseScheduleWeekdays(raw); hasDays {
		if !allowedDays[now.Weekday()] {
			return false
		}
	}

	m := reScheduleTime.FindStringSubmatch(raw)
	if len(m) != 5 {
		return true
	}
	sh, _ := strconv.Atoi(m[1])
	sm, _ := strconv.Atoi(m[2])
	eh, _ := strconv.Atoi(m[3])
	em, _ := strconv.Atoi(m[4])
	cur := now.Hour()*60 + now.Minute()
	start := sh*60 + sm
	end := eh*60 + em
	if start <= end {
		return cur >= start && cur <= end
	}
	// Overnight window (e.g. 22:00 - 06:00)
	return cur >= start || cur <= end
}

// matchHTTPHeaderRules evaluates arbitrary HTTP header rules in format:
//   "Header-Name: pattern" or "Header-Name=pattern" (comma or newline separated)
// Supports @empty, @exists, *wildcards*, /regex/, and exact case-insensitive match.
func matchHTTPHeaderRules(headers http.Header, raw string) bool {
	if strings.TrimSpace(raw) == "" {
		return true
	}
	parts := strings.FieldsFunc(raw, func(r rune) bool {
		return r == '\n' || r == '\r' || r == ','
	})
	hasValidRule := false
	for _, part := range parts {
		rule := strings.TrimSpace(part)
		if rule == "" {
			continue
		}
		sepIdx := strings.IndexAny(rule, ":=")
		if sepIdx <= 0 {
			continue
		}
		hasValidRule = true
		hName := strings.TrimSpace(rule[:sepIdx])
		pattern := strings.TrimSpace(rule[sepIdx+1:])
		actual := ""
		if headers != nil {
			actual = strings.TrimSpace(headers.Get(hName))
		}
		if strings.EqualFold(pattern, "@exists") {
			if actual != "" {
				return true
			}
			continue
		}
		if matchPatternList(actual, pattern) {
			return true
		}
	}
	return !hasValidRule
}

// matchVersionRule supports accurate component-wise version comparisons
// (>= 14, > 17.9, <= 17.5.2, < 15.1.0) so 17.10 > 17.9 and 17.5.2 > 17.5.1,
// as well as wildcard/regex patterns (17.*, 14).
func matchVersionRule(actualVer, raw string) bool {
	if strings.TrimSpace(raw) == "" {
		return true
	}
	actualParts, hasActual := parseVersionParts(actualVer)
	parts := strings.FieldsFunc(raw, func(r rune) bool {
		return r == '\n' || r == '\r' || r == ','
	})
	for _, p := range parts {
		token := strings.TrimSpace(p)
		if token == "" {
			continue
		}
		for _, op := range []string{">=", "<=", ">", "<"} {
			if strings.HasPrefix(token, op) {
				targetStr := strings.TrimSpace(strings.TrimPrefix(token, op))
				targetParts, ok := parseVersionParts(targetStr)
				if !ok || !hasActual {
					goto nextToken
				}
				cmp := compareVersionParts(actualParts, targetParts)
				switch op {
				case ">=":
					if cmp >= 0 {
						return true
					}
				case "<=":
					if cmp <= 0 {
						return true
					}
				case ">":
					if cmp > 0 {
						return true
					}
				case "<":
					if cmp < 0 {
						return true
					}
				}
				goto nextToken
			}
		}
		if matchPatternList(actualVer, token) {
			return true
		}
	nextToken:
	}
	return false
}

func parseVersionParts(s string) ([]int, bool) {
	s = strings.TrimSpace(s)
	if s == "" {
		return nil, false
	}
	// Handle "10/11" -> "10", "17_5_1" -> "17.5.1"
	if idx := strings.Index(s, "/"); idx > 0 {
		s = s[:idx]
	}
	s = strings.ReplaceAll(s, "_", ".")
	rawParts := strings.Split(s, ".")
	out := make([]int, 0, len(rawParts))
	for _, rp := range rawParts {
		rp = strings.TrimSpace(rp)
		if rp == "" {
			continue
		}
		n, err := strconv.Atoi(rp)
		if err != nil {
			return nil, false
		}
		out = append(out, n)
	}
	if len(out) == 0 {
		return nil, false
	}
	return out, true
}

func compareVersionParts(a, b []int) int {
	maxLen := len(a)
	if len(b) > maxLen {
		maxLen = len(b)
	}
	for i := 0; i < maxLen; i++ {
		av, bv := 0, 0
		if i < len(a) {
			av = a[i]
		}
		if i < len(b) {
			bv = b[i]
		}
		if av < bv {
			return -1
		}
		if av > bv {
			return 1
		}
	}
	return 0
}
