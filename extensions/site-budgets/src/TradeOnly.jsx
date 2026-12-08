// Shown on Company Management to customers who aren't on a trade account.
const FEATURES = [
  'Budget tracking',
  'POD (proof of delivery) tracking',
  'Report exporting',
  'Shopping lists',
  'Trade pricing based on spend tiers',
];

export function TradeOnly() {
  return (
    <s-section>
      <s-stack direction="block" gap="base">
        <s-heading>This page is for trade customers</s-heading>
        <s-text>Features include:</s-text>
        <s-stack direction="block" gap="small-200">
          {FEATURES.map((f) => <s-text key={f}>• {f}</s-text>)}
        </s-stack>
      </s-stack>
    </s-section>
  );
}
