# 需求-源码-Rubric 追溯矩阵（#9924 Verdant Canopy Foundation）

| 演进轮次 | 需求要点 | 实现位置 (`03_reference_solution`) | 校验条款 (`04_rubric/evaluate.mjs`) |
| :--- | :--- | :--- | :--- |
| Turn 1 | 深森绿导航、使命门户、4 指标、流域图 | `src/App.tsx`, `public/diagrams/arch-watershed.svg` | `V-01`, `V-02`, `V-04`, `V-05`, `F-01`, `F-02` |
| Turn 1 | 8 个实地保护站筛选、URL Query 同步、3 路可关详情弹窗 | `src/data/programs.json`, `src/App.tsx` | `V-06`, `F-03`, `F-04`, `F-05`, `F-06`, `F-07`, `F-08`, `Q-03`, `Q-04` |
| Turn 2 | 资助影响力与配捐测算、10 年固碳 SVG 曲线、JSON 导出 | `src/impact.ts`, `src/App.tsx` | `V-08`, `F-10`, `F-11`, `Q-06`, `Q-07` |
| Turn 2 | 3 档护林赞助计划年/月付联动切换 | `src/data/donor_tiers.json`, `src/App.tsx` | `V-07`, `F-09`, `Q-05` |
| Turn 3 | 志愿者表单拦截、ZH/EN 双语、WCAG 对比度、打印与移动端抽屉 | `src/styles.css`, `src/App.tsx` | `V-09`, `V-10`, `V-11`, `V-12`, `F-12`, `F-13`, `F-14`, `Q-01`, `Q-02`, `Q-08`, `Q-09`, `Q-10` |
