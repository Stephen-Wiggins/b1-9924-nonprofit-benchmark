import { FormEvent, useEffect, useMemo, useState } from "react";
import rawPrograms from "./data/programs.json";
import rawTiers from "./data/donor_tiers.json";
import { computeImpact } from "./impact";

type RoutePath = "/" | "/programs" | "/impact" | "/volunteer";
type Lang = "zh" | "en";

interface ConservationSite {
  id: string;
  region: "Delta" | "Archipelago" | "Estuary";
  tier: "Seed" | "Scale";
  hectares: number;
  seedlings: number;
  titleZh: string;
  titleEn: string;
  summaryZh: string;
  summaryEn: string;
  image: string;
  milestonesZh: string[];
  milestonesEn: string[];
}

interface DonorTier {
  id: string;
  nameZh: string;
  nameEn: string;
  popular?: boolean;
  monthlyPriceRmb: number;
  annualMonthlyPriceRmb: number;
  perksZh: string[];
  perksEn: string[];
}

const VALID_ROUTES: RoutePath[] = ["/", "/programs", "/impact", "/volunteer"];

function parseRoute(p: string): RoutePath {
  return (VALID_ROUTES.includes(p as RoutePath) ? p : "/") as RoutePath;
}

export function App() {
  const [route, setRoute] = useState<RoutePath>(() => parseRoute(window.location.pathname));
  const [lang, setLang] = useState<Lang>(() => (window.localStorage.getItem("vc-lang") === "en" ? "en" : "zh"));
  const [mobileOpen, setMobileOpen] = useState(false);

  const initParams = new URLSearchParams(window.location.search);
  const [regionFilter, setRegionFilter] = useState(initParams.get("region") || "ALL");
  const [tierFilter, setTierFilter] = useState(initParams.get("tier") || "ALL");
  const [selectedSite, setSelectedSite] = useState<ConservationSite | null>(null);

  // Impact estimator state
  const [monthlyGrant, setMonthlyGrant] = useState(2000);
  const [matchMult, setMatchMult] = useState<1 | 2>(1);
  const [exportStatus, setExportStatus] = useState("");

  // Donor tiers + Volunteer form state
  const [billing, setBilling] = useState<"annual" | "monthly">("annual");
  const [volName, setVolName] = useState("");
  const [volEmail, setVolEmail] = useState("");
  const [volHours, setVolHours] = useState("16");
  const [volErrors, setVolErrors] = useState<{ name?: string; email?: string; hours?: string }>({});
  const [volReceipt, setVolReceipt] = useState("");

  const sites = rawPrograms as ConservationSite[];
  const tiers = rawTiers as DonorTier[];

  useEffect(() => {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    window.localStorage.setItem("vc-lang", lang);
  }, [lang]);

  useEffect(() => {
    const onPop = () => {
      setRoute(parseRoute(window.location.pathname));
      const p = new URLSearchParams(window.location.search);
      setRegionFilter(p.get("region") || "ALL");
      setTierFilter(p.get("tier") || "ALL");
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (!selectedSite) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedSite(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedSite]);

  const navigate = (nextRoute: RoutePath) => {
    window.history.pushState({}, "", nextRoute);
    setRoute(nextRoute);
    setMobileOpen(false);
  };

  const updateProgramFilters = (nextRegion: string, nextTier: string) => {
    setRegionFilter(nextRegion);
    setTierFilter(nextTier);
    const p = new URLSearchParams();
    if (nextRegion !== "ALL") p.set("region", nextRegion);
    if (nextTier !== "ALL") p.set("tier", nextTier);
    const qs = p.toString();
    window.history.replaceState({}, "", qs ? `/programs?${qs}` : "/programs");
  };

  const filteredSites = useMemo(() => {
    return sites.filter((s) => {
      if (regionFilter !== "ALL" && s.region !== regionFilter) return false;
      if (tierFilter !== "ALL" && s.tier !== tierFilter) return false;
      return true;
    });
  }, [sites, regionFilter, tierFilter]);

  const impact = useMemo(() => computeImpact(monthlyGrant, matchMult), [monthlyGrant, matchMult]);

  const handleExportGrant = () => {
    const payload = {
      foundation: "Verdant Canopy Foundation (Synthetic)",
      inputs: { monthlyGrantRmb: monthlyGrant, matchMultiplier: matchMult },
      outputs: impact,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `verdant-pledge-${monthlyGrant}rmb-${matchMult}x.json`;
    a.click();
    URL.revokeObjectURL(url);
    setExportStatus(
      lang === "zh"
        ? `已导出承诺书 JSON：${impact.saplingsFunded} 株树苗（${impact.hectaresRestored} ha）`
        : `Exported pledge JSON: ${impact.saplingsFunded} saplings (${impact.hectaresRestored} ha)`,
    );
  };

  const handleVolunteerSubmit = (e: FormEvent) => {
    e.preventDefault();
    const errs: { name?: string; email?: string; hours?: string } = {};
    if (!volName.trim()) errs.name = lang === "zh" ? "请输入志愿者姓名" : "Volunteer name required";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(volEmail.trim())) {
      errs.email = lang === "zh" ? "请输入有效联系邮箱" : "Enter a valid email";
    }
    const hrs = Number(volHours);
    if (!Number.isFinite(hrs) || hrs <= 0) {
      errs.hours = lang === "zh" ? "可服务工时须大于 0" : "Available hours must be > 0";
    }
    setVolErrors(errs);
    if (Object.keys(errs).length > 0) {
      setVolReceipt("");
      return;
    }
    const idNum = 3200 + ((volName.trim().length * 29 + hrs * 17) % 6000);
    setVolReceipt(
      lang === "zh"
        ? `志愿登记成功｜登记编号：VC-2026-${idNum}｜${volName.trim()}（${volEmail.trim()}，${hrs} 小时/月）`
        : `Volunteer registered | ID: VC-2026-${idNum} | ${volName.trim()} (${volEmail.trim()}, ${hrs} h/mo)`,
    );
  };

  const maxTons = Math.max(...impact.yearlyTrajectory.map((y) => y.cumulativeTons), 1);

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <header className="site-header">
        <div className="hdr-inner">
          <button type="button" className="brand-btn" onClick={() => navigate("/")}>
            <img src="/diagrams/brand-mark.svg" alt="Verdant Canopy logo" width="36" height="36" />
            <span>Verdant Canopy</span>
          </button>

          <nav className="nav-links" aria-label="Main Navigation">
            <button type="button" data-nav="/" className={`nav-btn ${route === "/" ? "active" : ""}`} onClick={() => navigate("/")}>
              {lang === "zh" ? "首页" : "Home"}
            </button>
            <button type="button" data-nav="/programs" className={`nav-btn ${route === "/programs" ? "active" : ""}`} onClick={() => navigate("/programs")}>
              {lang === "zh" ? "保护项目" : "Field Sites"}
            </button>
            <button type="button" data-nav="/impact" className={`nav-btn ${route === "/impact" ? "active" : ""}`} onClick={() => navigate("/impact")}>
              {lang === "zh" ? "影响测算" : "Impact Lab"}
            </button>
            <button type="button" data-nav="/volunteer" className={`nav-btn ${route === "/volunteer" ? "active" : ""}`} onClick={() => navigate("/volunteer")}>
              {lang === "zh" ? "捐赠与志愿" : "Support & Volunteer"}
            </button>
          </nav>

          <div className="hdr-actions">
            <button
              type="button"
              data-testid="lang-toggle"
              className="lang-btn"
              onClick={() => setLang((c) => (c === "zh" ? "en" : "zh"))}
            >
              {lang === "zh" ? "EN" : "中文"}
            </button>
            <button
              type="button"
              data-testid="mobile-menu-btn"
              className="mobile-menu-btn"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((v) => !v)}
            >
              {lang === "zh" ? "菜单" : "Menu"}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="mobile-drawer" data-testid="mobile-drawer">
            <button type="button" className="nav-btn" onClick={() => navigate("/")}>{lang === "zh" ? "首页" : "Home"}</button>
            <button type="button" className="nav-btn" onClick={() => navigate("/programs")}>{lang === "zh" ? "保护项目" : "Field Sites"}</button>
            <button type="button" className="nav-btn" onClick={() => navigate("/impact")}>{lang === "zh" ? "影响测算" : "Impact Lab"}</button>
            <button type="button" className="nav-btn" onClick={() => navigate("/volunteer")}>{lang === "zh" ? "捐赠与志愿" : "Support & Volunteer"}</button>
          </div>
        )}
      </header>

      <main className="container">
        {route === "/" && (
          <>
            <section className="hero-panel">
              <div>
                <span className="tag" style={{ background: "#0E8A78", color: "#FFFFFF" }}>
                  {lang === "zh" ? "非营利蓝碳与海岸红树林保护（合成示范）" : "Coastal Mangrove & Blue-Carbon NGO (Synthetic)"}
                </span>
                <h1 style={{ fontSize: 32, margin: "12px 0 10px", lineHeight: 1.25 }}>
                  {lang === "zh" ? "守护河口红树林带，公开审计每一笔资助去向" : "Restoring Coastal Mangroves with Open Field Auditing"}
                </h1>
                <p style={{ color: "#D1FAE5", margin: "0 0 18px" }}>
                  {lang === "zh"
                    ? "93.5% 善款直达滩涂育苗与社区巡护；管理费用率严格封顶 6.5%，全流域数据可核查。"
                    : "93.5% of funds reach nursery planting and local ranger squads; overhead capped at 6.5%."}
                </p>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button type="button" className="btn-primary" data-testid="hero-explore-btn" onClick={() => navigate("/programs")}>
                    {lang === "zh" ? "浏览 8 个实地保护站" : "Explore 8 Field Sites"}
                  </button>
                  <button type="button" className="btn-secondary" onClick={() => navigate("/impact")}>
                    {lang === "zh" ? "测算捐赠固碳成效" : "Impact Calculator"}
                  </button>
                </div>
              </div>
              <div>
                <img src="/diagrams/arch-watershed.svg" alt="Watershed Restoration Architecture" style={{ width: "100%", height: "auto", display: "block", borderRadius: 12 }} />
              </div>
            </section>

            <section className="grid-4" aria-label="Conservation KPIs">
              <article className="card" data-kpi-card>
                <div style={{ fontSize: 13, color: "var(--muted)" }}>{lang === "zh" ? "累计复绿海岸湿地" : "Restored Coastline"}</div>
                <div style={{ fontSize: 28, fontWeight: 800, color: "var(--primary)" }}>1,830 ha</div>
              </article>
              <article className="card" data-kpi-card>
                <div style={{ fontSize: 13, color: "var(--muted)" }}>{lang === "zh" ? "直达一线资金比例" : "Direct Field Ratio"}</div>
                <div style={{ fontSize: 28, fontWeight: 800, color: "var(--accent)" }}>93.5%</div>
              </article>
              <article className="card" data-kpi-card>
                <div style={{ fontSize: 13, color: "var(--muted)" }}>{lang === "zh" ? "活跃监测示范站" : "Active Field Sites"}</div>
                <div style={{ fontSize: 28, fontWeight: 800 }}>8 站</div>
              </article>
              <article className="card" data-kpi-card>
                <div style={{ fontSize: 13, color: "var(--muted)" }}>{lang === "zh" ? "社区联合巡护户数" : "Ranger Households"}</div>
                <div style={{ fontSize: 28, fontWeight: 800 }}>460 户</div>
              </article>
            </section>
          </>
        )}

        {route === "/programs" && (
          <section>
            <h1 style={{ fontSize: 26, margin: "0 0 8px" }}>{lang === "zh" ? "海岸实地保护站档案" : "Field Conservation Directory"}</h1>
            <p style={{ color: "var(--muted)", margin: "0 0 18px" }}>
              {lang === "zh" ? "支持按流域区域与资助层级过滤，筛选状态同步写入地址栏并支持详情抽屉。" : "Filter sites by region and tier with synced URL query state."}
            </p>

            <div className="card" style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", marginBottom: 20 }}>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {(["ALL", "Delta", "Archipelago", "Estuary"] as const).map((reg) => (
                  <button
                    key={reg}
                    type="button"
                    data-filter-region={reg}
                    className={`btn-secondary ${regionFilter === reg ? "active" : ""}`}
                    onClick={() => updateProgramFilters(reg, tierFilter)}
                  >
                    {reg}
                  </button>
                ))}
              </div>

              <select
                data-testid="tier-select"
                value={tierFilter}
                onChange={(e) => updateProgramFilters(regionFilter, e.target.value)}
                style={{ padding: "8px 12px", borderRadius: 8, border: "1px solid var(--border)", fontSize: 13 }}
              >
                <option value="ALL">{lang === "zh" ? "全部资助层级 (8)" : "All Funding Tiers (8)"}</option>
                <option value="Seed">Seed</option>
                <option value="Scale">Scale</option>
              </select>

              <span data-testid="site-count" style={{ marginLeft: "auto", fontWeight: 700, fontSize: 14 }}>
                {filteredSites.length} {lang === "zh" ? "处站点" : "sites"}
              </span>
            </div>

            <div className="grid-3">
              {filteredSites.map((s) => (
                <article key={s.id} className="card" data-site-card={s.id} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <img src={s.image} alt={s.region} style={{ width: "100%", height: 120, objectFit: "cover", borderRadius: 10 }} />
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span className="tag">{s.region}</span>
                    <span style={{ fontSize: 12, color: "var(--muted)" }}>{s.tier} · {s.hectares} ha</span>
                  </div>
                  <h2 style={{ fontSize: 17, margin: 0 }}>{lang === "zh" ? s.titleZh : s.titleEn}</h2>
                  <p style={{ fontSize: 14, color: "var(--muted)", margin: 0, flex: 1 }}>
                    {lang === "zh" ? s.summaryZh : s.summaryEn}
                  </p>
                  <button type="button" className="btn-primary" data-open-site={s.id} onClick={() => setSelectedSite(s)}>
                    {lang === "zh" ? "查看透明档案" : "Open Dossier"}
                  </button>
                </article>
              ))}
            </div>
          </section>
        )}

        {route === "/impact" && (
          <section>
            <h1 style={{ fontSize: 26, margin: "0 0 8px" }}>{lang === "zh" ? "公益资助影响力测算实验室" : "Conservation Impact & Carbon Ledger"}</h1>
            <p style={{ color: "var(--muted)", margin: "0 0 20px" }}>
              {lang === "zh" ? "输入月度资助金额并选择配捐比例，自动模拟 10 年红树林固碳累积趋势与公开资金明细。" : "Adjust monthly sponsorship and matching ratio to model 10-year sequestration."}
            </p>

            <div className="grid-2">
              <article className="card">
                <h2 style={{ margin: "0 0 14px", fontSize: 18 }}>{lang === "zh" ? "1. 资助与配捐设定" : "1. Sponsorship Inputs"}</h2>
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <label>
                    <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>{lang === "zh" ? "月度认养资助额 (RMB)" : "Monthly Grant (RMB)"}</div>
                    <input
                      id="grant-input"
                      type="number"
                      min={200}
                      max={200000}
                      value={monthlyGrant}
                      onChange={(e) => setMonthlyGrant(Number(e.target.value))}
                      style={{ width: "100%", padding: "9px 10px", borderRadius: 8, border: "1px solid var(--border)" }}
                    />
                  </label>

                  <label>
                    <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>{lang === "zh" ? "公益匹配系数" : "Matching Multiplier"}</div>
                    <select
                      id="match-select"
                      value={matchMult}
                      onChange={(e) => setMatchMult(Number(e.target.value) as 1 | 2)}
                      style={{ width: "100%", padding: "9px 10px", borderRadius: 8, border: "1px solid var(--border)" }}
                    >
                      <option value={1}>1x 标准捐赠（无配捐）</option>
                      <option value={2}>2x 生态联合配捐 (1:1 Match)</option>
                    </select>
                  </label>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <div style={{ background: "#ECFDF5", padding: 12, borderRadius: 10 }}>
                      <div style={{ fontSize: 12, color: "var(--muted)" }}>{lang === "zh" ? "年度入滩红树幼苗" : "Annual Saplings"}</div>
                      <div data-testid="impact-saplings" style={{ fontSize: 22, fontWeight: 800, color: "var(--primary)" }}>{impact.saplingsFunded.toLocaleString()} 株</div>
                    </div>
                    <div style={{ background: "#EFF6FF", padding: 12, borderRadius: 10 }}>
                      <div style={{ fontSize: 12, color: "var(--muted)" }}>{lang === "zh" ? "预计年固碳能力" : "Annual Carbon"}</div>
                      <div data-testid="impact-tco2" style={{ fontSize: 22, fontWeight: 800, color: "var(--accent)" }}>{impact.annualCarbonTons} tCO2</div>
                    </div>
                  </div>

                  <div style={{ fontSize: 13, color: "var(--muted)" }}>
                    {lang === "zh" ? "年度入池总款" : "Annual Pool"}：<strong data-testid="impact-pool">¥{impact.effectiveAnnualPoolRmb.toLocaleString()}</strong> · {lang === "zh" ? "管理费严格 ≤ 6.5%" : "Overhead <= 6.5%"}
                  </div>

                  <button type="button" className="btn-primary" data-testid="export-pledge-btn" onClick={handleExportGrant}>
                    {lang === "zh" ? "导出资助承诺书 JSON" : "Export Pledge Spec JSON"}
                  </button>
                  {exportStatus && (
                    <div data-testid="pledge-export-status" style={{ fontSize: 13, fontWeight: 700, color: "var(--primary)" }}>
                      {exportStatus}
                    </div>
                  )}
                </div>
              </article>

              <article className="card">
                <h2 style={{ margin: "0 0 6px", fontSize: 18 }}>{lang === "zh" ? "2. 10 年红树林累积固碳趋势" : "2. 10-Year Cumulative Carbon Curve"}</h2>
                <p style={{ fontSize: 13, color: "var(--muted)", margin: "0 0 12px" }}>
                  {lang === "zh" ? "虚线代表零基线基准线（tCO2），10 个年度观测节点随配捐倍数同步缩放" : "Dashed zero-baseline with 10 yearly trajectory points"}
                </p>

                <svg viewBox="0 0 560 220" data-testid="carbon-svg" style={{ width: "100%", height: "auto", display: "block" }}>
                  <line
                    data-testid="zero-baseline"
                    x1="40"
                    y1="186"
                    x2="540"
                    y2="186"
                    stroke="#64748B"
                    strokeWidth="2"
                    strokeDasharray="6 4"
                  />
                  <polyline
                    fill="none"
                    stroke="#0E8A78"
                    strokeWidth="3"
                    points={impact.yearlyTrajectory
                      .map((pt, i) => {
                        const x = 56 + i * 52;
                        const y = 186 - (pt.cumulativeTons / maxTons) * 145;
                        return `${x},${y.toFixed(1)}`;
                      })
                      .join(" ")}
                  />
                  {impact.yearlyTrajectory.map((pt, i) => {
                    const x = 56 + i * 52;
                    const y = 186 - (pt.cumulativeTons / maxTons) * 145;
                    return (
                      <g key={pt.year}>
                        <circle cx={x} cy={y} r="5" fill="#0284C7" />
                        <text x={x} y="206" textAnchor="middle" fontSize="10" fill="#475569">
                          Y{pt.year}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </article>
            </div>
          </section>
        )}

        {route === "/volunteer" && (
          <section>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 18 }}>
              <div>
                <h1 style={{ fontSize: 26, margin: "0 0 6px" }}>{lang === "zh" ? "月捐护林阶梯与实地志愿者申请" : "Donor Tiers & Field Volunteer Application"}</h1>
                <p style={{ color: "var(--muted)", margin: 0 }}>{lang === "zh" ? "支持按年定额资助（享 8 折月均等价）与线下科考志愿者报名。" : "Annual vs Monthly sponsorship plans and volunteer dispatch validation."}</p>
              </div>

              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" data-billing-btn="annual" className={`btn-secondary ${billing === "annual" ? "active" : ""}`} onClick={() => setBilling("annual")}>
                  {lang === "zh" ? "按年定额 (8折)" : "Annual (-20%)"}
                </button>
                <button type="button" data-billing-btn="monthly" className={`btn-secondary ${billing === "monthly" ? "active" : ""}`} onClick={() => setBilling("monthly")}>
                  {lang === "zh" ? "按月资助" : "Monthly"}
                </button>
              </div>
            </div>

            <div className="grid-3" style={{ marginBottom: 28 }}>
              {tiers.map((tr) => {
                const p = billing === "annual" ? tr.annualMonthlyPriceRmb : tr.monthlyPriceRmb;
                return (
                  <article key={tr.id} data-tier-card={tr.id} className={`card ${tr.popular ? "featured" : ""}`}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <h2 style={{ fontSize: 18, margin: 0 }}>{lang === "zh" ? tr.nameZh : tr.nameEn}</h2>
                      {tr.popular && <span className="tag">{lang === "zh" ? "主推" : "Featured"}</span>}
                    </div>
                    <div data-tier-price={tr.id} style={{ fontSize: 26, fontWeight: 800, margin: "12px 0 10px", color: "var(--primary)" }}>
                      ¥{p.toLocaleString()} / 月
                    </div>
                    <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14 }}>
                      {(lang === "zh" ? tr.perksZh : tr.perksEn).map((pk) => (
                        <li key={pk} style={{ marginBottom: 4 }}>{pk}</li>
                      ))}
                    </ul>
                  </article>
                );
              })}
            </div>

            <article className="card">
              <h2 style={{ fontSize: 20, margin: "0 0 12px" }}>{lang === "zh" ? "实地滩涂科考志愿者登记（合成演示）" : "Field Volunteer Registration (Synthetic Demo)"}</h2>
              <form onSubmit={handleVolunteerSubmit} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
                <div>
                  <label style={{ fontSize: 13, fontWeight: 700, display: "block", marginBottom: 4 }}>{lang === "zh" ? "申请人姓名" : "Applicant Name"}</label>
                  <input
                    id="vol-name"
                    value={volName}
                    onChange={(e) => setVolName(e.target.value)}
                    placeholder="林溪（合成测试）"
                    style={{ width: "100%", padding: "9px 10px", borderRadius: 8, border: "1px solid var(--border)" }}
                  />
                  {volErrors.name && <div className="err-msg" data-testid="err-name">{volErrors.name}</div>}
                </div>

                <div>
                  <label style={{ fontSize: 13, fontWeight: 700, display: "block", marginBottom: 4 }}>{lang === "zh" ? "联系邮箱" : "Contact Email"}</label>
                  <input
                    id="vol-email"
                    value={volEmail}
                    onChange={(e) => setVolEmail(e.target.value)}
                    placeholder="field@synthetic-ngo.exam"
                    style={{ width: "100%", padding: "9px 10px", borderRadius: 8, border: "1px solid var(--border)" }}
                  />
                  {volErrors.email && <div className="err-msg" data-testid="err-email">{volErrors.email}</div>}
                </div>

                <div>
                  <label style={{ fontSize: 13, fontWeight: 700, display: "block", marginBottom: 4 }}>{lang === "zh" ? "每月可志愿工时" : "Monthly Hours"}</label>
                  <input
                    id="vol-hours"
                    type="number"
                    value={volHours}
                    onChange={(e) => setVolHours(e.target.value)}
                    style={{ width: "100%", padding: "9px 10px", borderRadius: 8, border: "1px solid var(--border)" }}
                  />
                  {volErrors.hours && <div className="err-msg" data-testid="err-hours">{volErrors.hours}</div>}
                </div>

                <div style={{ display: "flex", alignItems: "flex-end" }}>
                  <button type="submit" className="btn-primary" data-testid="submit-vol-btn" style={{ width: "100%" }}>
                    {lang === "zh" ? "提交志愿申请" : "Register Volunteer"}
                  </button>
                </div>
              </form>

              {volReceipt && (
                <div data-testid="vol-receipt" style={{ marginTop: 14, padding: 12, borderRadius: 10, background: "#ECFDF5", color: "#065F46", fontWeight: 700, fontSize: 14 }}>
                  {volReceipt}
                </div>
              )}
            </article>
          </section>
        )}
      </main>

      {selectedSite && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedSite(null);
          }}
        >
          <div className="modal-panel" role="dialog" aria-modal="true" aria-labelledby="site-modal-title">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
              <div>
                <span className="tag">{selectedSite.region} · {selectedSite.tier}</span>
                <h2 id="site-modal-title" style={{ margin: "8px 0 6px", fontSize: 21 }}>
                  {lang === "zh" ? selectedSite.titleZh : selectedSite.titleEn}
                </h2>
              </div>
              <button type="button" className="btn-secondary" data-testid="close-site-btn" onClick={() => setSelectedSite(null)}>
                {lang === "zh" ? "关闭" : "Close"}
              </button>
            </div>
            <p style={{ color: "var(--muted)" }}>{lang === "zh" ? selectedSite.summaryZh : selectedSite.summaryEn}</p>
            <div style={{ marginBottom: 12, fontSize: 14, fontWeight: 700 }}>
              {lang === "zh" ? "规划面积与苗木" : "Scope"}：{selectedSite.hectares} ha · {selectedSite.seedlings.toLocaleString()} {lang === "zh" ? "株" : "saplings"}
            </div>
            <h3 style={{ fontSize: 15, marginBottom: 8 }}>{lang === "zh" ? "关键验收里程碑" : "Audit Milestones"}</h3>
            <ul style={{ margin: 0, paddingLeft: 20 }}>
              {(lang === "zh" ? selectedSite.milestonesZh : selectedSite.milestonesEn).map((ms) => (
                <li key={ms} style={{ marginBottom: 6 }}>{ms}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
