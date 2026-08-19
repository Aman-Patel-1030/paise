"use client";

/**
 * The rewards catalogue and the redeem flow: select -> confirm -> done.
 *
 * The balance updates optimistically the instant the user confirms, and
 * `useRedeem` restores the pre-mutation snapshot if the call fails. What this
 * component adds on top is the *user-facing* half of that recovery: the dialog
 * stays open on failure, explains what went wrong in the language of the
 * specific error code, and offers the action again. A rollback the user cannot
 * see looks like the click did nothing.
 */

import { useState } from "react";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import type { ApiError } from "@/lib/api";
import { formatCurrency, formatDateTime, formatNumber } from "@/lib/format";
import { useBalance, useRedeem, useRedemptions, useRewards } from "@/lib/hooks/useDashboardData";
import type { Reward } from "@/lib/types";
import { RewardIcon } from "./RewardIcon";
import styles from "./RewardsCatalogue.module.css";

function CoinAmount({ value }: { value: number }) {
  return (
    <span className={styles.coins}>
      <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="8" r="6.5" fill="currentColor" opacity="0.3" />
        <circle cx="8" cy="8" r="3.2" fill="currentColor" />
      </svg>
      {formatNumber(value)}
    </span>
  );
}

/** Turns an API error code into something a person can act on. */
function explainRedeemFailure(error: ApiError): { title: string; message: string } {
  switch (error.code) {
    case "insufficient_coins": {
      const shortBy = Number(error.detail?.short_by ?? 0);
      return {
        title: "Not enough coins",
        message: shortBy
          ? `You need ${formatNumber(shortBy)} more coin${shortBy === 1 ? "" : "s"} for this reward. Your balance has not changed.`
          : "Your balance is too low for this reward. Nothing has been deducted.",
      };
    }
    case "reward_not_found":
      return {
        title: "Reward unavailable",
        message: "That reward no longer exists. Your balance has not changed.",
      };
    case "reward_inactive":
      return {
        title: "Reward withdrawn",
        message: "This reward was taken off the catalogue. Your balance has not changed.",
      };
    case "network_error":
      return {
        title: "Could not reach the server",
        message: "Your coins are untouched. Check your connection and try again.",
      };
    default:
      return {
        title: "Redemption failed",
        message: `${error.message} Your balance has not changed.`,
      };
  }
}

export function RewardsCatalogue() {
  const { data: rewards, isLoading, error, refetch } = useRewards();
  const { data: balance } = useBalance();
  const redeem = useRedeem();
  const toast = useToast();

  const [selected, setSelected] = useState<Reward | null>(null);
  const [confirmed, setConfirmed] = useState<{ reward: Reward; remaining: number } | null>(null);
  const [failure, setFailure] = useState<{ title: string; message: string } | null>(null);

  function openConfirm(reward: Reward) {
    setFailure(null);
    setConfirmed(null);
    setSelected(reward);
  }

  function closeDialog() {
    // Never close mid-flight: the optimistic balance is still unresolved.
    if (redeem.isPending) return;
    setSelected(null);
    setConfirmed(null);
    setFailure(null);
  }

  function handleConfirm() {
    if (!selected) return;

    redeem.mutate(
      { rewardId: selected.id, coinCost: selected.coin_cost },
      {
        onSuccess: (data) => {
          setConfirmed({ reward: selected, remaining: data.balance.balance });
          setFailure(null);
          toast.push({
            tone: "success",
            title: "Reward redeemed",
            message: `${selected.title} is on its way.`,
          });
        },
        onError: (apiError) => {
          // The hook has already rolled the balance back; this is the part the
          // user sees. The dialog stays open so they can retry or back out.
          const explanation = explainRedeemFailure(apiError);
          setFailure(explanation);
          toast.push({ tone: "error", ...explanation });
        },
      },
    );
  }

  if (error) {
    return (
      <Card>
        <ErrorState
          title="Could not load rewards"
          message={(error as Error).message}
          action={{ label: "Try again", onClick: () => refetch() }}
        />
      </Card>
    );
  }

  if (isLoading) {
    return (
      <div className={styles.grid}>
        {Array.from({ length: 6 }, (_, index) => (
          <Card key={index}>
            <div className={styles.card}>
              <Skeleton width={38} height={38} radius="var(--radius-lg)" />
              <Skeleton width="70%" height={16} />
              <Skeleton width="100%" height={32} />
              <Skeleton width="45%" height={20} />
            </div>
          </Card>
        ))}
      </div>
    );
  }

  if (!rewards?.length) {
    return (
      <Card>
        <EmptyState title="No rewards available" message="Check back soon." />
      </Card>
    );
  }

  const currentBalance = balance?.balance ?? 0;

  return (
    <>
      <div className={styles.grid}>
        {rewards.map((reward) => {
          const affordable = currentBalance >= reward.coin_cost;
          const progress = Math.min(100, (currentBalance / reward.coin_cost) * 100);
          const shortfall = reward.coin_cost - currentBalance;

          return (
            <Card key={reward.id} className={affordable ? undefined : styles.locked}>
              <div className={styles.card}>
                <div className={styles.top}>
                  <span className={styles.icon}>
                    <RewardIcon name={reward.icon} />
                  </span>
                  {affordable ? (
                    <Badge tone="success" plain>
                      Available
                    </Badge>
                  ) : (
                    <Badge tone="neutral" plain>
                      {Math.floor(progress)}% there
                    </Badge>
                  )}
                </div>

                <div>
                  <p className={styles.title}>{reward.title}</p>
                </div>

                <p className={styles.description}>{reward.description}</p>

                <div className={styles.cost}>
                  <CoinAmount value={reward.coin_cost} />
                  {reward.value_inr ? (
                    <span className={styles.worth}>worth {formatCurrency(reward.value_inr)}</span>
                  ) : null}
                </div>

                {!affordable ? (
                  <>
                    <div
                      className={styles.progress}
                      role="progressbar"
                      aria-valuenow={Math.floor(progress)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`Progress toward ${reward.title}`}
                    >
                      <span className={styles.progressFill} style={{ width: `${progress}%` }} />
                    </div>
                    <p className={styles.shortfall}>
                      {formatNumber(shortfall)} more coin{shortfall === 1 ? "" : "s"} needed
                    </p>
                  </>
                ) : null}

                <Button
                  variant={affordable ? "primary" : "secondary"}
                  disabled={!affordable}
                  fullWidth
                  onClick={() => openConfirm(reward)}
                >
                  {affordable ? "Redeem" : "Not enough coins"}
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      <Modal
        open={selected !== null}
        onClose={closeDialog}
        dismissible={!redeem.isPending}
        title={confirmed ? "Redeemed" : "Confirm redemption"}
        description={
          confirmed ? undefined : "Coins will be deducted from your balance straight away."
        }
        footer={
          confirmed ? (
            <Button variant="primary" onClick={closeDialog}>
              Done
            </Button>
          ) : (
            <>
              <Button variant="ghost" onClick={closeDialog} disabled={redeem.isPending}>
                Cancel
              </Button>
              <Button variant="primary" onClick={handleConfirm} loading={redeem.isPending}>
                {failure ? "Try again" : `Redeem for ${formatNumber(selected?.coin_cost ?? 0)}`}
              </Button>
            </>
          )
        }
      >
        {confirmed ? (
          <div className={styles.done}>
            <span className={styles.doneIcon} aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <path
                  d="m6 12.5 4 4 8-9"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <p className={styles.doneTitle}>{confirmed.reward.title}</p>
            <p className={styles.doneMessage}>
              Redeemed for {formatNumber(confirmed.reward.coin_cost)} coins. You have{" "}
              {formatNumber(confirmed.remaining)} coins left.
            </p>
          </div>
        ) : selected ? (
          <>
            <div className={styles.confirmReward}>
              <span className={styles.icon}>
                <RewardIcon name={selected.icon} />
              </span>
              <div>
                <p className={styles.confirmTitle}>{selected.title}</p>
                <p className={styles.confirmDescription}>{selected.description}</p>
              </div>
            </div>

            <dl className={styles.ledger}>
              <div className={styles.ledgerRow}>
                <dt>Current balance</dt>
                <dd className={styles.ledgerValue}>{formatNumber(currentBalance)}</dd>
              </div>
              <div className={styles.ledgerRow}>
                <dt>This reward</dt>
                <dd className={[styles.ledgerValue, styles.ledgerCost].join(" ")}>
                  &minus;{formatNumber(selected.coin_cost)}
                </dd>
              </div>
              <div className={[styles.ledgerRow, styles.ledgerTotal].join(" ")}>
                <dt>Balance after</dt>
                <dd className={styles.ledgerValue}>
                  {formatNumber(Math.max(0, currentBalance - selected.coin_cost))}
                </dd>
              </div>
            </dl>

            {failure ? (
              <div style={{ marginTop: "var(--space-4)" }}>
                <ErrorState title={failure.title} message={failure.message} />
              </div>
            ) : null}
          </>
        ) : null}
      </Modal>
    </>
  );
}

export function RedemptionHistory() {
  const { data: redemptions, isLoading } = useRedemptions();

  if (isLoading) {
    return (
      <Card>
        <CardHeader title="Recent redemptions" />
        <div style={{ padding: "0 var(--space-5) var(--space-5)" }}>
          <Skeleton height={44} />
        </div>
      </Card>
    );
  }

  if (!redemptions?.length) {
    return (
      <Card>
        <CardHeader title="Recent redemptions" />
        <EmptyState
          title="Nothing redeemed yet"
          message="Rewards you redeem will be listed here."
        />
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader title="Recent redemptions" subtitle={`${redemptions.length} total`} flush />
      <div className={styles.history}>
        {redemptions.map((redemption) => (
          <div key={redemption.id} className={styles.historyRow}>
            <div>
              <p className={styles.historyTitle}>{redemption.reward_title}</p>
              <p className={styles.historyDate}>{formatDateTime(redemption.created_at)}</p>
            </div>
            <span className={styles.historyCost}>
              &minus;{formatNumber(redemption.coins_spent)}
            </span>
          </div>
        ))}
      </div>
    </Card>
  );
}
