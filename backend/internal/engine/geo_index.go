package engine

import (
	"log"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/oschwald/maxminddb-golang"
)

type GeoOption struct {
	Value    string `json:"value"`
	Label    string `json:"label"`
	Sublabel string `json:"sublabel"`
	Country  string `json:"country"`

	// Precomputed lowercased fields for fast in-memory search
	valLow   string
	ruLow    string
	labelLow string
}

type GeoIndex struct {
	mu           sync.RWMutex
	ready        bool
	regions      []GeoOption
	cities       []GeoOption
	regionEnToRu map[string]string
	regionRuToEn map[string][]string
	cityEnToRu   map[string]string
	cityRuToEn   map[string][]string
}

func NewGeoIndex() *GeoIndex {
	return &GeoIndex{
		regionEnToRu: make(map[string]string),
		regionRuToEn: make(map[string][]string),
		cityEnToRu:   make(map[string]string),
		cityRuToEn:   make(map[string][]string),
	}
}

// BuildFromReader scans all networks in GeoLite2-City.mmdb once in the background
// and builds an in-RAM bilingual (EN <-> RU) index of all world regions and cities.
func (g *GeoIndex) BuildFromReader(r *maxminddb.Reader) {
	if r == nil {
		return
	}
	start := time.Now()

	seenRegion := make(map[string]struct{}, 8192)
	seenCity := make(map[string]struct{}, 131072)

	regions := make([]GeoOption, 0, 5000)
	cities := make([]GeoOption, 0, 100000)

	regionEnToRu := make(map[string]string, 8192)
	regionRuToEn := make(map[string][]string, 4096)
	cityEnToRu := make(map[string]string, 65536)
	cityRuToEn := make(map[string][]string, 32768)

	appendUnique := func(m map[string][]string, k, v string) {
		for _, existing := range m[k] {
			if existing == v {
				return
			}
		}
		m[k] = append(m[k], v)
	}

	networks := r.Networks(maxminddb.SkipAliasedNetworks)
	for networks.Next() {
		var rec geoCityRecord
		if _, err := networks.Network(&rec); err != nil {
			continue
		}
		cc := strings.ToUpper(strings.TrimSpace(rec.Country.ISOCode))
		ccLow := strings.ToLower(cc)

		if len(rec.Subdivisions) > 0 {
			en := strings.TrimSpace(rec.Subdivisions[0].Names["en"])
			ru := strings.TrimSpace(rec.Subdivisions[0].Names["ru"])
			if en == "" {
				en = ru
			}
			if en != "" {
				enLow := strings.ToLower(en)
				key := ccLow + "\x00" + enLow
				if _, ok := seenRegion[key]; !ok {
					seenRegion[key] = struct{}{}
					display := en
					if ru != "" {
						display = ru
					}
					label := display
					if cc != "" {
						label = display + " (" + cc + ")"
					}
					regions = append(regions, GeoOption{
						Value:    en,
						Label:    label,
						Sublabel: en,
						Country:  cc,
						valLow:   enLow,
						ruLow:    strings.ToLower(ru),
						labelLow: strings.ToLower(label),
					})
				}
				if ru != "" {
					ruLow := strings.ToLower(ru)
					if ccLow != "" {
						regionEnToRu[ccLow+":"+enLow] = ru
					}
					if _, exists := regionEnToRu[enLow]; !exists {
						regionEnToRu[enLow] = ru
					}
					appendUnique(regionRuToEn, ruLow, enLow)
				}
			}
		}

		cityEn := strings.TrimSpace(rec.City.Names["en"])
		cityRu := strings.TrimSpace(rec.City.Names["ru"])
		if cityEn == "" {
			cityEn = cityRu
		}
		if cityEn != "" {
			enLow := strings.ToLower(cityEn)
			key := ccLow + "\x00" + enLow
			if _, ok := seenCity[key]; !ok {
				seenCity[key] = struct{}{}
				display := cityEn
				if cityRu != "" {
					display = cityRu
				}
				label := display
				if cc != "" {
					label = display + " (" + cc + ")"
				}
				cities = append(cities, GeoOption{
					Value:    cityEn,
					Label:    label,
					Sublabel: cityEn,
					Country:  cc,
					valLow:   enLow,
					ruLow:    strings.ToLower(cityRu),
					labelLow: strings.ToLower(label),
				})
			}
			if cityRu != "" {
				ruLow := strings.ToLower(cityRu)
				if ccLow != "" {
					cityEnToRu[ccLow+":"+enLow] = cityRu
				}
				if _, exists := cityEnToRu[enLow]; !exists {
					cityEnToRu[enLow] = cityRu
				}
				appendUnique(cityRuToEn, ruLow, enLow)
			}
		}
	}

	sortGeoOptions := func(list []GeoOption) {
		sort.Slice(list, func(i, j int) bool {
			// Put entries with Russian translation slightly ahead when browsing without query
			iHasRu := list[i].ruLow != ""
			jHasRu := list[j].ruLow != ""
			if iHasRu != jHasRu {
				return iHasRu
			}
			return list[i].labelLow < list[j].labelLow
		})
	}
	sortGeoOptions(regions)
	sortGeoOptions(cities)

	g.mu.Lock()
	g.regions = regions
	g.cities = cities
	g.regionEnToRu = regionEnToRu
	g.regionRuToEn = regionRuToEn
	g.cityEnToRu = cityEnToRu
	g.cityRuToEn = cityRuToEn
	g.ready = true
	g.mu.Unlock()

	log.Printf("GeoIndex built from GeoLite2-City: %d regions, %d cities in %v", len(regions), len(cities), time.Since(start).Round(time.Millisecond))
}

func (g *GeoIndex) IsReady() bool {
	if g == nil {
		return false
	}
	g.mu.RLock()
	defer g.mu.RUnlock()
	return g.ready
}

// LocalizeRegion converts canonical English region name (including DB-IP Lite results)
// into Russian if a translation exists in GeoLite2-City.
func (g *GeoIndex) LocalizeRegion(country, raw string) string {
	trimmed := strings.TrimSpace(raw)
	if g == nil || trimmed == "" || trimmed == UnknownValue {
		return raw
	}
	low := strings.ToLower(trimmed)
	ccLow := strings.ToLower(strings.TrimSpace(country))

	g.mu.RLock()
	defer g.mu.RUnlock()
	if ccLow != "" {
		if ru, ok := g.regionEnToRu[ccLow+":"+low]; ok && ru != "" {
			return ru
		}
	}
	if ru, ok := g.regionEnToRu[low]; ok && ru != "" {
		return ru
	}
	return raw
}

// LocalizeCity converts canonical English city name (including DB-IP Lite results)
// into Russian if a translation exists in GeoLite2-City.
func (g *GeoIndex) LocalizeCity(country, raw string) string {
	trimmed := strings.TrimSpace(raw)
	if g == nil || trimmed == "" || trimmed == UnknownValue {
		return raw
	}
	low := strings.ToLower(trimmed)
	ccLow := strings.ToLower(strings.TrimSpace(country))

	g.mu.RLock()
	defer g.mu.RUnlock()
	if ccLow != "" {
		if ru, ok := g.cityEnToRu[ccLow+":"+low]; ok && ru != "" {
			return ru
		}
	}
	if ru, ok := g.cityEnToRu[low]; ok && ru != "" {
		return ru
	}
	return raw
}

// ExpandAliases returns all known lowercased forms (original + EN + RU) for a region or city.
// Used for bilingual filter matching in both Stream Engine and ClickHouse Report Builder.
func (g *GeoIndex) ExpandAliases(kind, raw string) []string {
	low := strings.ToLower(strings.TrimSpace(raw))
	if low == "" {
		return nil
	}
	out := []string{low}
	if g == nil {
		return out
	}
	add := func(v string) {
		if v == "" {
			return
		}
		for _, e := range out {
			if e == v {
				return
			}
		}
		out = append(out, v)
	}

	g.mu.RLock()
	defer g.mu.RUnlock()
	if kind == "region" {
		if ru, ok := g.regionEnToRu[low]; ok {
			add(strings.ToLower(ru))
		}
		if ens, ok := g.regionRuToEn[low]; ok {
			for _, en := range ens {
				add(en)
			}
		}
	} else {
		if ru, ok := g.cityEnToRu[low]; ok {
			add(strings.ToLower(ru))
		}
		if ens, ok := g.cityRuToEn[low]; ok {
			for _, en := range ens {
				add(en)
			}
		}
	}
	return out
}

// MatchGeo checks if actual and target represent the same region/city regardless of language (EN or RU).
func (g *GeoIndex) MatchGeo(kind, actual, target string) bool {
	aLow := strings.ToLower(strings.TrimSpace(actual))
	tLow := strings.ToLower(strings.TrimSpace(target))
	if aLow == "" || tLow == "" {
		return false
	}
	if aLow == tLow {
		return true
	}
	if g == nil {
		return false
	}
	aAliases := g.ExpandAliases(kind, aLow)
	tAliases := g.ExpandAliases(kind, tLow)
	for _, a := range aAliases {
		for _, t := range tAliases {
			if a == t {
				return true
			}
		}
	}
	return false
}

// Search searches all world regions or cities by Russian or English name (prefix matches ranked first).
func (g *GeoIndex) Search(kind, query, country string, limit int) []GeoOption {
	if g == nil {
		return []GeoOption{}
	}
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	q := strings.ToLower(strings.TrimSpace(query))
	ccFilter := strings.ToUpper(strings.TrimSpace(country))

	g.mu.RLock()
	defer g.mu.RUnlock()

	src := g.cities
	if kind == "region" {
		src = g.regions
	}
	if len(src) == 0 {
		return []GeoOption{}
	}

	if q == "" {
		out := make([]GeoOption, 0, limit)
		for _, opt := range src {
			if ccFilter != "" && opt.Country != ccFilter {
				continue
			}
			out = append(out, opt)
			if len(out) >= limit {
				break
			}
		}
		return out
	}

	exact := make([]GeoOption, 0, 8)
	prefix := make([]GeoOption, 0, limit)
	substr := make([]GeoOption, 0, limit)

	for _, opt := range src {
		if ccFilter != "" && opt.Country != ccFilter {
			continue
		}
		if opt.valLow == q || (opt.ruLow != "" && opt.ruLow == q) {
			exact = append(exact, opt)
			continue
		}
		if strings.HasPrefix(opt.valLow, q) || (opt.ruLow != "" && strings.HasPrefix(opt.ruLow, q)) {
			if len(prefix) < limit {
				prefix = append(prefix, opt)
			}
			continue
		}
		if len(substr) < limit && (strings.Contains(opt.labelLow, q) || strings.Contains(opt.valLow, q)) {
			substr = append(substr, opt)
		}
	}

	out := make([]GeoOption, 0, limit)
	for _, bucket := range [][]GeoOption{exact, prefix, substr} {
		for _, opt := range bucket {
			out = append(out, opt)
			if len(out) >= limit {
				return out
			}
		}
	}
	return out
}
