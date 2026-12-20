import type { PublicReport } from "@/lib/tokenwise/reports/snapshot";
import { comparisonWidths, formatPreviewMoney, formatPreviewPercent } from "@/lib/tokenwise/reports/preview-format";

const colors = {
  background: "#2C2018", surface: "#382A20", text: "#E8D4B9", muted: "#BBA78F",
  olive: "#A4A16A", terracotta: "#B47C50", border: "#78604A",
};

export function ReportPreview({ report }: { report: PublicReport }) {
  const { currentMonthlyCost, optimizedMonthlyCost, annualSavings, savingsPercent } = report.snapshot.totals;
  const annual = formatPreviewMoney(annualSavings);
  const subtitle = annualSavings === 0 ? `No savings estimated · ${formatPreviewPercent(savingsPercent)} cost reduction`
    : `Estimated monthly cost reduction · ${formatPreviewPercent(savingsPercent)}`;
  const widths = comparisonWidths(currentMonthlyCost, optimizedMonthlyCost);
  const rows = [
    { label: "Current monthly cost", value: formatPreviewMoney(currentMonthlyCost), width: widths.current, color: colors.terracotta },
    { label: "Optimized monthly cost", value: formatPreviewMoney(optimizedMonthlyCost), width: widths.optimized, color: colors.olive },
  ];
  return (
    <div style={{
      width: "100%", height: "100%", display: "flex", flexDirection: "column",
      backgroundColor: colors.background, color: colors.text, padding: "38px 48px", fontFamily: "Instrument",
    }}>
      <div style={{ display: "flex", flexDirection: "column", height: "100%", border: `1px solid ${colors.border}`,
        padding: "25px 34px", backgroundColor: colors.surface }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingBottom: 17,
          borderBottom: `1px solid ${colors.border}` }}>
          <div style={{ display: "flex", alignItems: "center", fontSize: 37 }}>
            <span style={{ display: "flex", width: 27, height: 27, border: `2px solid ${colors.olive}`,
              marginRight: 13, alignItems: "center", justifyContent: "center", color: colors.olive, fontSize: 18 }}>T</span>
            TokenWise
          </div>
          <span style={{ fontFamily: "Plex", fontSize: 17, color: colors.muted }}>SHARED COST STUDY</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", padding: "18px 0 17px" }}>
          <span style={{ fontFamily: "Plex", fontSize: 20, color: colors.muted }}>ESTIMATED ANNUAL SAVINGS</span>
          <span style={{ fontFamily: "Plex", fontSize: annual.length > 12 ? 58 : 76, color: colors.olive,
            lineHeight: 1.2 }}>{annual}</span>
          <span style={{ fontSize: 25, color: colors.muted }}>
            {subtitle}
          </span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", borderTop: `1px solid ${colors.border}`, paddingTop: 15 }}>
          {rows.map((row) => (
            <div key={row.label} style={{ display: "flex", alignItems: "center", marginBottom: 12 }}>
              <span style={{ fontSize: 24, width: 260, color: colors.text }}>{row.label}</span>
              <div style={{ display: "flex", flex: 1, height: 10, backgroundColor: colors.background }}>
                <div style={{ display: "flex", width: `${row.width}%`, height: 10, backgroundColor: row.color }} />
              </div>
              <span style={{ display: "flex", justifyContent: "flex-end", fontFamily: "Plex",
                fontSize: row.value.length > 12 ? 21 : 26, width: 245, marginLeft: 18,
                color: colors.text }}>{row.value}</span>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: "auto", color: colors.muted,
          fontFamily: "Plex", fontSize: 15 }}>
          <span>ESTIMATES · USD</span><span>PRICES CHECKED {report.snapshot.pricingCheckedOn}</span>
        </div>
      </div>
    </div>
  );
}
