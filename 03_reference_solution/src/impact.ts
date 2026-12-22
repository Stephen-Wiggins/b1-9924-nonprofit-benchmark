export interface ImpactEstimate {
  monthlyGrantRmb: number;
  matchMultiplier: 1 | 2;
  effectiveAnnualPoolRmb: number;
  fieldDirectRmb: number;
  saplingsFunded: number;
  hectaresRestored: number;
  annualCarbonTons: number;
  yearlyTrajectory: { year: number; cumulativeTons: number }[];
}

export function computeImpact(monthlyGrantRmb: number, matchMultiplier: 1 | 2): ImpactEstimate {
  const safeGrant = Math.max(200, monthlyGrantRmb);
  const annualTotal = safeGrant * 12 * matchMultiplier;
  const fieldDirectRmb = Math.round(annualTotal * 0.935);
  const saplingsFunded = Math.round(fieldDirectRmb / 25);
  const hectaresRestored = Number((saplingsFunded / 800).toFixed(2));
  const annualCarbonTons = Number((hectaresRestored * 14.5).toFixed(1));
  const yearlyTrajectory = Array.from({ length: 10 }, (_, idx) => {
    const yr = idx + 1;
    // Compound root biomass establishment factor
    const factor = (yr * (1 + yr * 0.04)) / 1.04;
    return {
      year: yr,
      cumulativeTons: Number((annualCarbonTons * factor).toFixed(1)),
    };
  });
  return {
    monthlyGrantRmb: safeGrant,
    matchMultiplier,
    effectiveAnnualPoolRmb: annualTotal,
    fieldDirectRmb,
    saplingsFunded,
    hectaresRestored,
    annualCarbonTons,
    yearlyTrajectory,
  };
}
