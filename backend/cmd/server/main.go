package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"traxio/internal/analytics"
	"traxio/internal/api"
	"traxio/internal/config"
	"traxio/internal/db"
	"traxio/internal/engine"
	"traxio/internal/landings"
	"traxio/internal/postback"
)

func main() {
	cfg := config.Load()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	store, err := db.Connect(ctx, cfg)
	if err != nil {
		log.Fatalf("database init failed: %v", err)
	}
	defer store.Close()

	detector := engine.NewDetector(cfg.GeoIPCityDB, cfg.GeoIPASNDB)
	defer detector.Close()
	detector.BotDB.StartUpdater(ctx)

	eng := engine.New(store, detector)
	if err := eng.ReloadSnapshot(ctx); err != nil {
		log.Printf("initial snapshot warning: %v", err)
	}
	eng.StartWorkers(ctx)

	lpMgr := landings.NewManager(cfg.StorageDir)
	pbSvc := postback.NewService(store)
	anSvc := analytics.NewService(store)

	srv := api.NewServer(cfg, store, eng, lpMgr, pbSvc, anSvc)
	srv.LoadCustomBotDBFromPG(ctx)
	srv.StartDomainMonitor(ctx)
	srv.StartUpdateChecker(ctx)
	httpSrv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           srv.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		log.Printf("TRAXIO Production Engine & API listening on :%s", cfg.Port)
		if err := httpSrv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("http server error: %v", err)
		}
	}()

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
	<-sigCh
	log.Println("Shutting down TRAXIO gracefully...")
	cancel()

	shutCtx, shutCancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer shutCancel()
	_ = httpSrv.Shutdown(shutCtx)
}
