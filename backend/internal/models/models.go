package models

import "time"

type StreamFilter struct {
	ID    string   `json:"id"`
	Key   string   `json:"key"`
	Label string   `json:"label"`
	Mode  string   `json:"mode"` // accept | reject
	Value string   `json:"value"`
	Tags  []string `json:"tags"`
}

type StreamLandingItem struct {
	ID        string `json:"id"`
	LandingID string `json:"landingId"`
	Name      string `json:"name"`
	Weight    int    `json:"weight"`
}

type StreamOfferItem struct {
	ID      string `json:"id"`
	OfferID string `json:"offerId"`
	Name    string `json:"name"`
	Weight  int    `json:"weight"`
}

type Stream struct {
	ID             string              `json:"id"`
	CampaignID     string              `json:"campaignId"`
	Position       int                 `json:"position"`
	Name           string              `json:"name"`
	Type           string              `json:"type"` // forced | regular | default
	Active         bool                `json:"active"`
	Weight         int                 `json:"weight"`
	SchemaType     string              `json:"schemaType"` // landings_offers | redirect | action
	ActionType     string              `json:"actionType"` // local_whitepage | redirect_302 | meta_redirect | curl | show_404 | show_html | nothing
	RedirectURL    string              `json:"redirectUrl"`
	Landings       []StreamLandingItem `json:"landings"`
	Offers         []StreamOfferItem   `json:"offers"`
	FilterRelation string              `json:"filterRelation"` // AND | OR
	Filters        []StreamFilter      `json:"filters"`
	Comment        string              `json:"comment"`
	// Aggregated stats (filled from ClickHouse)
	Clicks       uint64  `json:"clicks"`
	UniqueClicks uint64  `json:"uniqueClicks"`
	Leads        uint64  `json:"leads"`
	ROI          float64 `json:"roi"`
}

type CampaignParameter struct {
	Key         string `json:"key"`
	Name        string `json:"name"`
	Param       string `json:"param"`
	Placeholder string `json:"placeholder"`
}

type Campaign struct {
	ID           string              `json:"id"`
	Name         string              `json:"name"`
	GroupName    string              `json:"group"`
	Alias        string              `json:"alias"`
	Token        string              `json:"token"`
	DomainID     *string             `json:"domainId,omitempty"`
	Domain       string              `json:"domain"`
	SourceID     *string             `json:"sourceId,omitempty"`
	Source       string              `json:"source"`
	CostModel    string              `json:"costModel"`
	CostValue    float64             `json:"costValue"`
	Status          string              `json:"status"`
	SmartCHRedirect bool                `json:"smartChRedirect"`
	Parameters      []CampaignParameter `json:"parameters"`
	Streams      []Stream            `json:"streams"`
	Clicks       uint64   `json:"clicks"`
	UniqueClicks uint64   `json:"uniqueClicks"`
	BotsCount    uint64   `json:"botsCount"`
	BotsPercent  float64  `json:"botsPercent"`
	Leads        uint64   `json:"leads"`
	CR           float64  `json:"cr"`
	Cost         float64  `json:"cost"`
	Revenue      float64  `json:"revenue"`
	Profit       float64  `json:"profit"`
	ROI          float64  `json:"roi"`
}

type Domain struct {
	ID                string    `json:"id"`
	Domain            string    `json:"domain"`
	SSLStatus         string    `json:"ssl"`
	DefaultCampaignID *string   `json:"defaultCampaignId,omitempty"`
	CampaignsCount    int       `json:"campaigns"`
	Clicks24h         uint64    `json:"clicks24h"`
	Status            string    `json:"status"`
	CreatedAt         time.Time `json:"createdAt"`
}

type Landing struct {
	ID           string    `json:"id"`
	Name         string    `json:"name"`
	Type         string    `json:"type"`
	Group        string    `json:"group"`
	URL          string    `json:"url"`
	StoragePath  string    `json:"storagePath"`
	SizeBytes    int64     `json:"sizeBytes"`
	Clicks       uint64    `json:"clicks"`
	UniqueClicks uint64    `json:"uniqueClicks"`
	BotsCount    uint64    `json:"botsCount"`
	BotsPercent  float64   `json:"botsPercent"`
	LPClicks     uint64    `json:"lpClicks"`
	LPCTR        float64   `json:"lpCtr"`
	Leads        uint64    `json:"leads"`
	CR           float64   `json:"cr"`
	Cost         float64   `json:"cost"`
	Revenue      float64   `json:"revenue"`
	Profit       float64   `json:"profit"`
	ROI          float64   `json:"roi"`
	UpdatedAt    time.Time `json:"updatedAt"`
}

type Offer struct {
	ID                 string  `json:"id"`
	Name               string  `json:"name"`
	NetworkID          *string `json:"networkId,omitempty"`
	NetworkName        string  `json:"network"`
	NetworkOfferParams string  `json:"-"`
	URL                string  `json:"url"`
	Country      string  `json:"country"`
	Payout       float64 `json:"payout"`
	DailyCap     int     `json:"dailyCap"`
	Status       string  `json:"status"`
	Clicks       uint64  `json:"clicks"`
	UniqueClicks uint64  `json:"uniqueClicks"`
	BotsCount    uint64  `json:"botsCount"`
	BotsPercent  float64 `json:"botsPercent"`
	Leads        uint64  `json:"leads"`
	CR           float64 `json:"cr"`
	Cost         float64 `json:"cost"`
	Revenue      float64 `json:"revenue"`
	Profit       float64 `json:"profit"`
	ROI          float64 `json:"roi"`
}

type AffiliateNetwork struct {
	ID               string  `json:"id"`
	Name             string  `json:"name"`
	PostbackTemplate string  `json:"postback"`
	OfferParams      string  `json:"offerParams"`
	OffersCount      int     `json:"offers"`
	Clicks           uint64  `json:"clicks"`
	UniqueClicks     uint64  `json:"uniqueClicks"`
	BotsCount        uint64  `json:"botsCount"`
	BotsPercent      float64 `json:"botsPercent"`
	Leads            uint64  `json:"leads"`
	CR               float64 `json:"cr"`
	Cost             float64 `json:"cost"`
	Revenue          float64 `json:"revenue"`
	Profit           float64 `json:"profit"`
	ROI              float64 `json:"roi"`
}

type TrafficSource struct {
	ID             string  `json:"id"`
	Name           string  `json:"name"`
	PostbackURL    string  `json:"s2s"`
	ParamsTemplate string  `json:"params"`
	CampaignsCount int     `json:"campaigns"`
	Clicks         uint64  `json:"clicks"`
	UniqueClicks   uint64  `json:"uniqueClicks"`
	BotsCount      uint64  `json:"botsCount"`
	BotsPercent    float64 `json:"botsPercent"`
	Leads          uint64  `json:"leads"`
	CR             float64 `json:"cr"`
	Cost           float64 `json:"cost"`
	Revenue        float64 `json:"revenue"`
	Profit         float64 `json:"profit"`
	ROI            float64 `json:"roi"`
}

type CustomFilterOption struct {
	ID        string `json:"id"`
	FilterKey string `json:"filterKey"`
	Label     string `json:"label"`
	Value     string `json:"value"`
}

type ClickEvent struct {
	ClickID          string    `json:"id"`
	Timestamp        time.Time `json:"ts"`
	TimeStr          string    `json:"time"`
	CampaignID       string    `json:"campaignId"`
	Campaign         string    `json:"campaign"`
	StreamID         string    `json:"streamId"`
	Stream           string    `json:"stream"`
	LandingID        string    `json:"landingId"`
	LandingName      string    `json:"landingName"`
	OfferID          string    `json:"offerId"`
	OfferName        string    `json:"offerName"`
	SourceName       string    `json:"sourceName"`
	Domain           string    `json:"domain"`
	IP               string    `json:"ip"`
	Country          string    `json:"country"`
	Region           string    `json:"region"`
	City             string    `json:"city"`
	ISP              string    `json:"isp"`
	MobileOperator   string    `json:"mobileOperator"`
	ConnectionType   string    `json:"connectionType"`
	DeviceType       string    `json:"device"`
	DeviceModel      string    `json:"deviceModel"`
	OS               string    `json:"os"`
	OSVersion        string    `json:"osVersion"`
	Browser          string    `json:"browser"`
	BrowserVersion   string    `json:"browserVersion"`
	Language         string    `json:"language"`
	UserAgent        string    `json:"userAgent"`
	XRequestedWith   string    `json:"xRequestedWith"`
	Referer          string    `json:"referer"`
	Site             string    `json:"site"`
	SubID1           string    `json:"subId1"`
	SubID2           string    `json:"subId2"`
	SubID3           string    `json:"subId3"`
	SubID4           string    `json:"subId4"`
	SubID5           string    `json:"subId5"`
	Keyword          string    `json:"keyword"`
	IsUniqueCampaign uint8     `json:"isUniqueCampaign"`
	IsUniqueStream   uint8     `json:"isUniqueStream"`
	IsUniqueGlobal   uint8     `json:"isUniqueGlobal"`
	IsBot            uint8     `json:"isBot"`
	IsProxy          uint8     `json:"isProxy"`
	IsEmptyReferer   uint8     `json:"isEmptyReferer"`
	LPViewed         uint8     `json:"lpViewed"`
	Verdict          string    `json:"verdict"`
	VerdictReason    string    `json:"verdictReason"`
	Destination      string    `json:"destination"`
	Cost             float64   `json:"cost"`
	Revenue          float64   `json:"revenue"`
	Conversions      uint64    `json:"conversions"`
	ConversionStatus string    `json:"conversionStatus"`
	RawRequest       string    `json:"rawRequest,omitempty"`
	LatencyMs        float32   `json:"latencyMs"`
}
