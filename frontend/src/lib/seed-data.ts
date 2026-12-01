import { devigThreeWay, rankedProbabilityScore, sha256Hex, shinDevigTwoWay } from "./engines/calibration";
import {
  computeDixonColesGrid,
  computeEuroLeagueForecast,
  computeNbaForecast,
  computeTennisSymmetricForecast,
} from "./engines/sports-math";

export const SEED_SPORTS = [
  {
    id: "football",
    name: "Football / Soccer",
    category: "Goal Grid & Multi-Market",
    status: "active",
    primary_metric: "RPS & Log Loss",
    coverage_summary: "Tier 1–3 leagues: Premier League, La Liga, Bundesliga, Serie A, Ligue 1 + Tier 3 shrinkage",
  },
  {
    id: "nba",
    name: "NBA Basketball",
    category: "Tip-Off Elo + T-60 Injury",
    status: "active",
    primary_metric: "Brier & Log Loss",
    coverage_summary: "Regular season & playoffs with T-60 official injury PDF snapshots & Normal spread check",
  },
  {
    id: "euroleague",
    name: "EuroLeague Basketball",
    category: "Small-Sample Linear + Ridge",
    status: "active",
    primary_metric: "Brier & Total MAE",
    coverage_summary: "EuroLeague & EuroCup (~4k corpus) using 6-feature regularized Logistic & Ridge totals",
  },
  {
    id: "atp",
    name: "ATP Tennis",
    category: "Surface Elo + Symmetric ML",
    status: "active",
    primary_metric: "Log Loss & CLV",
    coverage_summary: "Separate ATP men's tour engine (Hard/Clay/Grass, BO3 & BO5, two-perspective symmetry)",
  },
  {
    id: "wta",
    name: "WTA Tennis",
    category: "Surface Elo + Symmetric ML",
    status: "active",
    primary_metric: "Log Loss & CLV",
    coverage_summary: "Separate WTA women's tour engine (independent serve/return distributions & calibration)",
  },
  {
    id: "mlb",
    name: "MLB Baseball (Plugin Slot)",
    category: "Pythagorean + Retrosheet",
    status: "experimental",
    primary_metric: "Log Loss",
    coverage_summary: "Plugin slot prepared for Retrosheet gamelogs; excluded from primary calibrated claims",
  },
  {
    id: "volleyball_mma",
    name: "Volleyball & MMA (Plugin Slot)",
    category: "Deferred SportPlugin",
    status: "unavailable",
    primary_metric: "Unavailable",
    coverage_summary: "Blocked pending verified historical corpus & walk-forward backtests",
  },
] as const;

export const SEED_COMPETITIONS = [
  { id: "epl", sport_id: "football", name: "English Premier League", tier: 1, surface: null, quality_score: 96, quality_status: "healthy" },
  { id: "laliga", sport_id: "football", name: "Spain La Liga", tier: 1, surface: null, quality_score: 94, quality_status: "healthy" },
  { id: "ekstraklasa", sport_id: "football", name: "Tier 3 Regional League (Shrinkage)", tier: 3, surface: null, quality_score: 71, quality_status: "degraded" },
  { id: "nba_reg", sport_id: "nba", name: "NBA Regular Season", tier: 1, surface: "Hardwood", quality_score: 95, quality_status: "healthy" },
  { id: "euroleague_rs", sport_id: "euroleague", name: "EuroLeague Regular Season", tier: 1, surface: "Hardwood", quality_score: 91, quality_status: "healthy" },
  { id: "atp_masters", sport_id: "atp", name: "ATP Tour Hard / Clay", tier: 1, surface: "Hard", quality_score: 93, quality_status: "healthy" },
  { id: "wta_1000", sport_id: "wta", name: "WTA 1000 & Tour", tier: 1, surface: "Hard", quality_score: 89, quality_status: "healthy" },
] as const;

export const SEED_MODELS = [
  {
    id: "mdl_fb_stack_v3",
    sport_id: "football",
    competition_scope: "Tier 1 Top-5 Leagues",
    model_family: "Dixon-Coles MLE + Nested OOF GBDT Stack",
    feature_mode: "odds_free",
    calibrator_name: "isotonic",
    version_tag: "v3.2.0",
    brier_score: 0.1942,
    log_loss: 0.9614,
    rps_score: 0.2009,
    ece_overall: 0.0082,
    ece_ev_subset: 0.0415,
    bootstrap_ci_json: { metric: "rps", ci95: [0.1978, 0.2041], vs_pinnacle_close_rps: 0.1981, positive_control_roi: 0.0514 },
    is_champion: true,
  },
  {
    id: "mdl_fb_market_v3",
    sport_id: "football",
    competition_scope: "Tier 1 Top-5 Leagues",
    model_family: "Market-Aware Linear Blend + Dixon-Coles",
    feature_mode: "market_aware",
    calibrator_name: "none",
    version_tag: "v3.2.0-mkt",
    brier_score: 0.1908,
    log_loss: 0.9498,
    rps_score: 0.1986,
    ece_overall: 0.0074,
    ece_ev_subset: 0.0221,
    bootstrap_ci_json: { metric: "rps", ci95: [0.1955, 0.2016], vs_pinnacle_close_rps: 0.1981 },
    is_champion: false,
  },
  {
    id: "mdl_nba_t60_v2",
    sport_id: "nba",
    competition_scope: "NBA (T-60 Frozen)",
    model_family: "CatBoost + LightGBM + T-60 Injury Value",
    feature_mode: "odds_free",
    calibrator_name: "none",
    version_tag: "v2.4.1",
    brier_score: 0.2033,
    log_loss: 0.6012,
    rps_score: null,
    ece_overall: 0.0185,
    ece_ev_subset: 0.0324,
    bootstrap_ci_json: { metric: "brier_delta_vs_elo", delta: -0.0044, ci95: [-0.0075, -0.0012], note: "Calibrator 'none' beat Platt (ECE 0.0417 vs 0.0646)" },
    is_champion: true,
  },
  {
    id: "mdl_nba_mkt_v2",
    sport_id: "nba",
    competition_scope: "NBA (Market-Aware)",
    model_family: "Elo + T-60 Injury + Open Line",
    feature_mode: "market_aware",
    calibrator_name: "none",
    version_tag: "v2.4.1-mkt",
    brier_score: 0.1968,
    log_loss: 0.5844,
    rps_score: null,
    ece_overall: 0.0132,
    ece_ev_subset: 0.0218,
    bootstrap_ci_json: { metric: "brier", ci95: [0.1912, 0.2024], close_benchmark_brier: 0.1948 },
    is_champion: false,
  },
  {
    id: "mdl_el_logreg_v1",
    sport_id: "euroleague",
    competition_scope: "EuroLeague & EuroCup",
    model_family: "6-Feature Regularized Logistic + Ridge Totals",
    feature_mode: "odds_free",
    calibrator_name: "none",
    version_tag: "v1.3.0",
    brier_score: 0.2165,
    log_loss: 0.6218,
    rps_score: null,
    ece_overall: 0.0194,
    ece_ev_subset: 0.0295,
    bootstrap_ci_json: { metric: "brier", ci95: [0.2098, 0.2234], totals_mae: 13.52, challenger_xgb_brier: 0.2258 },
    is_champion: true,
  },
  {
    id: "mdl_atp_sym_v2",
    sport_id: "atp",
    competition_scope: "ATP Tour (Separate Pool)",
    model_family: "Symmetric LightGBM + Surface Elo Decay",
    feature_mode: "odds_free",
    calibrator_name: "isotonic",
    version_tag: "v2.1.0",
    brier_score: 0.1988,
    log_loss: 0.5825,
    rps_score: null,
    ece_overall: 0.0141,
    ece_ev_subset: 0.0279,
    bootstrap_ci_json: { metric: "log_loss", ci95: [0.5761, 0.5892], encompassing_b_model: -0.042, symmetry_threshold: 0.10 },
    is_champion: true,
  },
  {
    id: "mdl_wta_sym_v2",
    sport_id: "wta",
    competition_scope: "WTA Tour (Separate Pool)",
    model_family: "Symmetric XGBoost + Surface Elo Decay",
    feature_mode: "odds_free",
    calibrator_name: "none",
    version_tag: "v2.1.0",
    brier_score: 0.2084,
    log_loss: 0.6041,
    rps_score: null,
    ece_overall: 0.0176,
    ece_ev_subset: 0.0312,
    bootstrap_ci_json: { metric: "log_loss", ci95: [0.5968, 0.6119], symmetry_threshold: 0.10 },
    is_champion: true,
  },
] as const;

export function buildSeedEvents() {
  const now = Date.now();
  const hours = (h: number) => new Date(now + h * 3600_000).toISOString();

  // Compute deterministic realistic model outputs for seeded upcoming & historical fixtures
  const fb1 = computeDixonColesGrid({ baseAttackHome: 1.72, baseAttackAway: 1.18, rho: -0.0313, eloDiff: 85 });
  const fb2 = computeDixonColesGrid({ baseAttackHome: 1.48, baseAttackAway: 1.32, rho: -0.0313, eloDiff: 18 });
  const fb3 = computeDixonColesGrid({ baseAttackHome: 1.38, baseAttackAway: 1.24, rho: -0.028, eloDiff: 32, tierShrinkage: 0.22 });
  const fbPast = computeDixonColesGrid({ baseAttackHome: 1.84, baseAttackAway: 0.96, rho: -0.0313, eloDiff: 124 });

  const nba1 = computeNbaForecast({
    eloHome: 1624,
    eloAway: 1568,
    homeB2B: false,
    awayB2B: true,
    homeInjuryImpactElo: -14,
    awayInjuryImpactElo: -42,
    standaloneSpreadHome: -5.5,
  });
  const nbaPast = computeNbaForecast({
    eloHome: 1595,
    eloAway: 1610,
    homeB2B: false,
    awayB2B: false,
    homeInjuryImpactElo: 0,
    awayInjuryImpactElo: -28,
    standaloneSpreadHome: -2.5,
  });

  const el1 = computeEuroLeagueForecast({
    eloDiff: 74,
    pm10Diff: 4.8,
    venueWinDiff: 0.21,
    restDiffCapped: 2,
    b2bDiff: 0,
    isEurocup: 0,
    homeAvgPtsFor: 85.4,
    awayAvgPtsFor: 80.2,
  });
  const elPast = computeEuroLeagueForecast({
    eloDiff: -35,
    pm10Diff: -2.4,
    venueWinDiff: 0.08,
    restDiffCapped: -1,
    b2bDiff: 1,
    isEurocup: 0,
    homeAvgPtsFor: 79.1,
    awayAvgPtsFor: 83.6,
  });

  const atp1 = computeTennisSymmetricForecast({
    tour: "atp",
    overallEloA: 1945,
    surfaceEloA: 1968,
    surfaceMatchesA: 48,
    daysIdleA: 12,
    overallEloB: 1852,
    surfaceEloB: 1810,
    surfaceMatchesB: 31,
    daysIdleB: 18,
    serveEdgePct: 3.1,
    bestOf: 3,
  });
  const atpPast = computeTennisSymmetricForecast({
    tour: "atp",
    overallEloA: 1890,
    surfaceEloA: 1915,
    surfaceMatchesA: 36,
    daysIdleA: 9,
    overallEloB: 1848,
    surfaceEloB: 1835,
    surfaceMatchesB: 28,
    daysIdleB: 14,
    serveEdgePct: 1.8,
    bestOf: 3,
  });

  const wta1 = computeTennisSymmetricForecast({
    tour: "wta",
    overallEloA: 1880,
    surfaceEloA: 1904,
    surfaceMatchesA: 34,
    daysIdleA: 10,
    overallEloB: 1824,
    surfaceEloB: 1795,
    surfaceMatchesB: 6, // low surface count triggers caution diagnostic
    daysIdleB: 52,
    serveEdgePct: 2.2,
    bestOf: 3,
  });

  const events = [
    {
      id: "evt_epl_ars_che",
      sport_id: "football",
      competition_id: "epl",
      home_name: "Arsenal",
      away_name: "Chelsea",
      scheduled_start_utc: hours(5),
      status: "scheduled",
      surface: null,
      venue_context: "Emirates Stadium · Tier 1 xG Active",
      home_elo: 1948,
      away_elo: 1863,
      market_open_json: { bookmaker: "Pinnacle", odds_home: 1.78, odds_draw: 3.85, odds_away: 4.55 },
      market_close_json: null,
      sport_features_json: {
        engine: "dixon_coles",
        baseAttackHome: 1.72,
        baseAttackAway: 1.18,
        rho: -0.0313,
        tierShrinkage: 0,
        computed: fb1,
        market_aware_probs: { home: 0.548, draw: 0.244, away: 0.208 },
      },
      result_json: null,
      model_id: "mdl_fb_stack_v3",
    },
    {
      id: "evt_laliga_rma_atm",
      sport_id: "football",
      competition_id: "laliga",
      home_name: "Real Madrid",
      away_name: "Atletico Madrid",
      scheduled_start_utc: hours(11),
      status: "scheduled",
      surface: null,
      venue_context: "Santiago Bernabeu · Derby Congestion Flag",
      home_elo: 1962,
      away_elo: 1944,
      market_open_json: { bookmaker: "Pinnacle", odds_home: 2.02, odds_draw: 3.45, odds_away: 3.85 },
      market_close_json: null,
      sport_features_json: {
        engine: "dixon_coles",
        baseAttackHome: 1.48,
        baseAttackAway: 1.32,
        rho: -0.0313,
        tierShrinkage: 0,
        computed: fb2,
        market_aware_probs: { home: 0.471, draw: 0.278, away: 0.251 },
      },
      result_json: null,
      model_id: "mdl_fb_stack_v3",
    },
    {
      id: "evt_t3_legia_lech",
      sport_id: "football",
      competition_id: "ekstraklasa",
      home_name: "Legia Warsaw",
      away_name: "Lech Poznan",
      scheduled_start_utc: hours(19),
      status: "scheduled",
      surface: null,
      venue_context: "Tier 3 Shrinkage Applied (No xG Feed)",
      home_elo: 1582,
      away_elo: 1550,
      market_open_json: { bookmaker: "Pinnacle", odds_home: 2.34, odds_draw: 3.3, odds_away: 3.12 },
      market_close_json: null,
      sport_features_json: {
        engine: "dixon_coles",
        baseAttackHome: 1.38,
        baseAttackAway: 1.24,
        rho: -0.028,
        tierShrinkage: 0.22,
        computed: fb3,
        market_aware_probs: { home: 0.415, draw: 0.285, away: 0.3 },
      },
      result_json: null,
      model_id: "mdl_fb_stack_v3",
    },
    {
      id: "evt_nba_bos_nyk",
      sport_id: "nba",
      competition_id: "nba_reg",
      home_name: "Boston Celtics",
      away_name: "New York Knicks",
      scheduled_start_utc: hours(4),
      status: "scheduled",
      surface: "Hardwood",
      venue_context: "TD Garden · T-60 Injury PDF Verified",
      home_elo: 1624,
      away_elo: 1568,
      market_open_json: { bookmaker: "Pinnacle", odds_home: 1.44, odds_away: 2.92, spread_home: -5.5 },
      market_close_json: null,
      sport_features_json: {
        engine: "nba_t60",
        homeB2B: false,
        awayB2B: true,
        homeInjuryImpactElo: -14,
        awayInjuryImpactElo: -42,
        standaloneSpreadHome: -5.5,
        injuries: [
          { team: "Boston Celtics", player: "K. Porzingis", status: "PROBABLE", playProb: 0.85, valueImpactElo: -14 },
          { team: "New York Knicks", player: "O. Anunoby", status: "OUT", playProb: 0.0, valueImpactElo: -42 },
        ],
        computed: nba1,
        market_aware_probs: { home: 0.681, away: 0.319 },
      },
      result_json: null,
      model_id: "mdl_nba_t60_v2",
    },
    {
      id: "evt_el_oly_rma",
      sport_id: "euroleague",
      competition_id: "euroleague_rs",
      home_name: "Olympiacos Piraeus",
      away_name: "Real Madrid Baloncesto",
      scheduled_start_utc: hours(7),
      status: "scheduled",
      surface: "Hardwood",
      venue_context: "Peace & Friendship Stadium · EuroLeague R14",
      home_elo: 1648,
      away_elo: 1574,
      market_open_json: { bookmaker: "Pinnacle", odds_home: 1.56, odds_away: 2.54, total_line: 163.5 },
      market_close_json: null,
      sport_features_json: {
        engine: "euroleague_linear",
        eloDiff: 74,
        pm10Diff: 4.8,
        venueWinDiff: 0.21,
        restDiffCapped: 2,
        b2bDiff: 0,
        isEurocup: 0,
        homeAvgPtsFor: 85.4,
        awayAvgPtsFor: 80.2,
        computed: el1,
        market_aware_probs: { home: 0.635, away: 0.365 },
      },
      result_json: null,
      model_id: "mdl_el_logreg_v1",
    },
    {
      id: "evt_atp_sin_med",
      sport_id: "atp",
      competition_id: "atp_masters",
      home_name: "Jannik Sinner",
      away_name: "Daniil Medvedev",
      scheduled_start_utc: hours(6),
      status: "scheduled",
      surface: "Hard",
      venue_context: "ATP Masters Hard · BO3 · Two-Perspective Symmetric",
      home_elo: 1945,
      away_elo: 1852,
      market_open_json: { bookmaker: "Pinnacle", odds_home: 1.52, odds_away: 2.66 },
      market_close_json: null,
      sport_features_json: {
        engine: "tennis_symmetric",
        tour: "atp",
        overallEloA: 1945,
        surfaceEloA: 1968,
        surfaceMatchesA: 48,
        daysIdleA: 12,
        overallEloB: 1852,
        surfaceEloB: 1810,
        surfaceMatchesB: 31,
        daysIdleB: 18,
        serveEdgePct: 3.1,
        bestOf: 3,
        computed: atp1,
        market_aware_probs: { home: 0.642, away: 0.358 },
      },
      result_json: null,
      model_id: "mdl_atp_sym_v2",
    },
    {
      id: "evt_wta_iga_ryb",
      sport_id: "wta",
      competition_id: "wta_1000",
      home_name: "Iga Swiatek",
      away_name: "Elena Rybakina",
      scheduled_start_utc: hours(9),
      status: "scheduled",
      surface: "Hard",
      venue_context: "WTA 1000 Hard · Caution: Opponent Low Surface Sample",
      home_elo: 1880,
      away_elo: 1824,
      market_open_json: { bookmaker: "Pinnacle", odds_home: 1.67, odds_away: 2.31 },
      market_close_json: null,
      sport_features_json: {
        engine: "tennis_symmetric",
        tour: "wta",
        overallEloA: 1880,
        surfaceEloA: 1904,
        surfaceMatchesA: 34,
        daysIdleA: 10,
        overallEloB: 1824,
        surfaceEloB: 1795,
        surfaceMatchesB: 6,
        daysIdleB: 52,
        serveEdgePct: 2.2,
        bestOf: 3,
        computed: wta1,
        market_aware_probs: { home: 0.584, away: 0.416 },
      },
      result_json: null,
      model_id: "mdl_wta_sym_v2",
    },
    // Historical Finished & Settled Fixtures for Ledger & Analytics
    {
      id: "evt_hist_fb_liv_eve",
      sport_id: "football",
      competition_id: "epl",
      home_name: "Liverpool",
      away_name: "Everton",
      scheduled_start_utc: hours(-48),
      status: "finished",
      surface: null,
      venue_context: "Anfield · Settled Historical Lock",
      home_elo: 1956,
      away_elo: 1832,
      market_open_json: { bookmaker: "Pinnacle", odds_home: 1.48, odds_draw: 4.5, odds_away: 7.1 },
      market_close_json: { bookmaker: "Pinnacle", odds_home: 1.43, odds_draw: 4.75, odds_away: 7.8 },
      sport_features_json: { engine: "dixon_coles", computed: fbPast, market_aware_probs: { home: 0.652, draw: 0.205, away: 0.143 } },
      result_json: { home_score: 2, away_score: 0, winner: "home", outcome_index: 0 },
      model_id: "mdl_fb_stack_v3",
    },
    {
      id: "evt_hist_nba_den_lal",
      sport_id: "nba",
      competition_id: "nba_reg",
      home_name: "Denver Nuggets",
      away_name: "Los Angeles Lakers",
      scheduled_start_utc: hours(-36),
      status: "finished",
      surface: "Hardwood",
      venue_context: "Ball Arena · T-60 Locked",
      home_elo: 1595,
      away_elo: 1610,
      market_open_json: { bookmaker: "Pinnacle", odds_home: 1.74, odds_away: 2.18, spread_home: -2.5 },
      market_close_json: { bookmaker: "Pinnacle", odds_home: 1.69, odds_away: 2.26, spread_home: -3.0 },
      sport_features_json: { engine: "nba_t60", computed: nbaPast, market_aware_probs: { home: 0.562, away: 0.438 } },
      result_json: { home_score: 118, away_score: 111, winner: "home", outcome_index: 0 },
      model_id: "mdl_nba_t60_v2",
    },
    {
      id: "evt_hist_el_pam_fen",
      sport_id: "euroleague",
      competition_id: "euroleague_rs",
      home_name: "Panathinaikos",
      away_name: "Fenerbahce",
      scheduled_start_utc: hours(-60),
      status: "finished",
      surface: "Hardwood",
      venue_context: "OAKA Arena · Settled Lock",
      home_elo: 1575,
      away_elo: 1610,
      market_open_json: { bookmaker: "Pinnacle", odds_home: 1.98, odds_away: 1.91, total_line: 162.5 },
      market_close_json: { bookmaker: "Pinnacle", odds_home: 2.04, odds_away: 1.86, total_line: 161.5 },
      sport_features_json: { engine: "euroleague_linear", computed: elPast, market_aware_probs: { home: 0.482, away: 0.518 } },
      result_json: { home_score: 79, away_score: 84, winner: "away", outcome_index: 1 },
      model_id: "mdl_el_logreg_v1",
    },
    {
      id: "evt_hist_atp_alc_zve",
      sport_id: "atp",
      competition_id: "atp_masters",
      home_name: "Carlos Alcaraz",
      away_name: "Alexander Zverev",
      scheduled_start_utc: hours(-24),
      status: "finished",
      surface: "Hard",
      venue_context: "ATP Masters · Settled Symmetric Lock",
      home_elo: 1890,
      away_elo: 1848,
      market_open_json: { bookmaker: "Pinnacle", odds_home: 1.69, odds_away: 2.27 },
      market_close_json: { bookmaker: "Pinnacle", odds_home: 1.65, odds_away: 2.34 },
      sport_features_json: { engine: "tennis_symmetric", computed: atpPast, market_aware_probs: { home: 0.585, away: 0.415 } },
      result_json: { home_score: 2, away_score: 1, winner: "home", outcome_index: 0 },
      model_id: "mdl_atp_sym_v2",
    },
  ];

  const lockedPredictions: Array<{
    id: string;
    event_id: string;
    model_id: string;
    feature_mode: "odds_free";
    market_key: string;
    predicted_probs_json: Record<string, number>;
    devig_market_probs_json: Record<string, number>;
    uncertainty_json: Record<string, unknown>;
    feature_snapshot_sha256: string;
    record_sha256: string;
    locked_at_utc: string;
    scheduled_start_utc: string;
    locked_by: string;
    evaluation?: {
      prediction_id: string;
      outcome_label: string;
      brier_score: number;
      log_loss: number;
      rps_score: number | null;
      clv_delta: number;
      edge_at_lock: number;
      settled_at_utc: string;
    };
  }> = [];

  for (const ev of events) {
    // Pre-lock historical events plus 2 upcoming already-locked slates (ARS vs CHE & BOS vs NYK)
    if (ev.status !== "finished" && ev.id !== "evt_epl_ars_che" && ev.id !== "evt_nba_bos_nyk") {
      continue;
    }
    const isFootball = ev.sport_id === "football";
    const computed = ev.sport_features_json.computed as Record<string, unknown>;
    const predProbs: Record<string, number> = isFootball
      ? { home: Number(computed.pHome), draw: Number(computed.pDraw), away: Number(computed.pAway) }
      : {
          home: Number(computed.pHome ?? computed.pSymmetricA),
          away: Number(computed.pAway ?? computed.pSymmetricB),
        };

    const mOpen = ev.market_open_json as unknown as Record<string, number>;
    let devigMap: Record<string, number>;
    if (isFootball) {
      const d = devigThreeWay(mOpen.odds_home, mOpen.odds_draw, mOpen.odds_away);
      devigMap = {
        home: Number(d.pHome.toFixed(4)),
        draw: Number(d.pDraw.toFixed(4)),
        away: Number(d.pAway.toFixed(4)),
      };
    } else {
      const s = shinDevigTwoWay(mOpen.odds_home, mOpen.odds_away);
      devigMap = {
        home: Number(s.pA.toFixed(4)),
        away: Number(s.pB.toFixed(4)),
      };
    }

    const lockMs = new Date(ev.scheduled_start_utc).getTime() - 45 * 60_000;
    const lockedAt = new Date(lockMs).toISOString();
    const featHash = sha256Hex({ event_id: ev.id, as_of: lockedAt, features: ev.sport_features_json });
    const recHash = sha256Hex({ event_id: ev.id, model_id: ev.model_id, predProbs, featHash, lockedAt });
    const predId = `pred_${ev.id}_lock`;

    let evaluation: (typeof lockedPredictions)[number]["evaluation"] | undefined;
    if (ev.status === "finished" && ev.result_json && ev.market_close_json) {
      const res = ev.result_json as { winner: "home" | "away" | "draw"; outcome_index: number };
      const mClose = ev.market_close_json as unknown as Record<string, number>;
      const closeDevig = isFootball
        ? devigThreeWay(mClose.odds_home, mClose.odds_draw, mClose.odds_away)
        : (() => {
            const s = shinDevigTwoWay(mClose.odds_home, mClose.odds_away);
            return { pHome: s.pA, pAway: s.pB };
          })();

      const probsArr = isFootball
        ? [predProbs.home, predProbs.draw, predProbs.away]
        : [predProbs.home, predProbs.away];
      const yVec = probsArr.map((_, idx) => (idx === res.outcome_index ? 1 : 0));
      const brier = probsArr.reduce((acc, p, i) => acc + (p - yVec[i]) ** 2, 0) / (isFootball ? 3 : 1);
      const pWin = Math.max(1e-6, probsArr[res.outcome_index]);
      const logLoss = -Math.log(pWin);
      const rps = isFootball ? rankedProbabilityScore(probsArr, res.outcome_index) : null;
      const clvDelta = closeDevig.pHome - devigMap.home;
      const edgeAtLock = predProbs.home - devigMap.home;

      evaluation = {
        prediction_id: predId,
        outcome_label: res.winner,
        brier_score: Number(brier.toFixed(4)),
        log_loss: Number(logLoss.toFixed(4)),
        rps_score: rps !== null ? Number(rps.toFixed(4)) : null,
        clv_delta: Number(clvDelta.toFixed(4)),
        edge_at_lock: Number(edgeAtLock.toFixed(4)),
        settled_at_utc: new Date(new Date(ev.scheduled_start_utc).getTime() + 3 * 3600_000).toISOString(),
      };
    }

    lockedPredictions.push({
      id: predId,
      event_id: ev.id,
      model_id: ev.model_id,
      feature_mode: "odds_free",
      market_key: isFootball ? "1x2" : "moneyline",
      predicted_probs_json: predProbs,
      devig_market_probs_json: devigMap,
      uncertainty_json: {
        calibration_tier: ev.competition_id === "ekstraklasa" || ev.sport_id === "wta" ? "caution" : "calibrated",
        sample_depth: ev.competition_id === "ekstraklasa" ? "thin" : "deep",
        symmetry_gap: (computed.symmetryGap as number | undefined) ?? null,
      },
      feature_snapshot_sha256: featHash,
      record_sha256: recHash,
      locked_at_utc: lockedAt,
      scheduled_start_utc: ev.scheduled_start_utc,
      locked_by: "system_freeze_cron",
      evaluation,
    });
  }

  return { events, lockedPredictions };
}

export const SEED_ALIASES = [
  {
    id: "alias_el_oly",
    provider_name: "the_odds_api",
    sport_id: "euroleague",
    raw_name: "Olympiacos BC Piraeus",
    suggested_canonical: "Olympiacos Piraeus",
    similarity_score: 0.94,
    status: "pending",
  },
  {
    id: "alias_atp_med",
    provider_name: "tennis_data_uk",
    sport_id: "atp",
    raw_name: "Medvedev D.",
    suggested_canonical: "Daniil Medvedev",
    similarity_score: 0.91,
    status: "pending",
  },
  {
    id: "alias_fb_rma",
    provider_name: "api_football",
    sport_id: "football",
    raw_name: "Real Madrid CF",
    suggested_canonical: "Real Madrid",
    similarity_score: 0.98,
    status: "approved",
  },
] as const;
