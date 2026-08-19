"use client";

import { PageHead } from "@/components/layout/AppShell";
import { RedemptionHistory, RewardsCatalogue } from "@/components/rewards/RewardsCatalogue";
import { Card } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/States";
import { formatNumber } from "@/lib/format";
import { useBalance } from "@/lib/hooks/useDashboardData";
import styles from "./rewards.module.css";

export default function RewardsPage() {
  const { data: balance, isLoading } = useBalance();

  return (
    <>
      <PageHead
        title="Rewards"
        subtitle="One coin for every ₹100 you spend on a successful payment, up to 100 coins per transaction."
      />

      <Card>
        <div className={styles.balanceCard}>
          <div>
            <p className={styles.balanceLabel}>Available balance</p>
            <p className={styles.balanceValue}>
              {isLoading || !balance ? (
                <Skeleton width={140} height={38} />
              ) : (
                <>
                  <svg
                    className={styles.balanceCoin}
                    width="28"
                    height="28"
                    viewBox="0 0 16 16"
                    aria-hidden="true"
                  >
                    <circle cx="8" cy="8" r="6.5" fill="currentColor" opacity="0.3" />
                    <circle cx="8" cy="8" r="3.2" fill="currentColor" />
                  </svg>
                  {formatNumber(balance.balance)}
                </>
              )}
            </p>
          </div>

          {balance ? (
            <dl className={styles.balanceMeta}>
              <div>
                <dt>Earned</dt>
                <dd>{formatNumber(balance.earned)}</dd>
              </div>
              <div>
                <dt>Redeemed</dt>
                <dd>{formatNumber(balance.spent)}</dd>
              </div>
            </dl>
          ) : null}
        </div>
      </Card>

      <RewardsCatalogue />
      <RedemptionHistory />
    </>
  );
}
