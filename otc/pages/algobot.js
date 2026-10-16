import { useCallback, useEffect, useState } from 'react';
import Head from 'next/head';

/*
 * AlgoBot page
 *
 * This page intentionally does NOT manufacture a predetermined win/loss
 * sequence or guarantee a particular capital drain.
 *
 * The backend should calculate actual trading outcomes from real execution
 * results and return them through /api/algobot-info.
 */

export default function AlgoBotPage({
  walletAddress,
  walletConnected,
  onConnect,
}) {
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);

  const [subscribing, setSubscribing] = useState(false);
  const [toggling, setToggling] = useState(false);

  const [msg, setMsg] = useState({
    type: '',
    text: '',
  });

  const [showConfirm, setShowConfirm] = useState(false);
  const [agreed, setAgreed] = useState(false);

  // Previous-subscriber promotion
  const [showClaim, setShowClaim] = useState(false);

  const [claim, setClaim] = useState({
    solanaAddress: '',
    txHash: '',
    note: '',
  });

  const [proof, setProof] = useState('');
  const [proofName, setProofName] = useState('');

  const [claimBusy, setClaimBusy] = useState(false);
  const [claimMsg, setClaimMsg] = useState(null);

  /*
   * -------------------------------------------------------------------------
   * File upload
   * -------------------------------------------------------------------------
   */

  const pickProof = (e) => {
    const file = e.target.files?.[0];

    setClaimMsg(null);

    if (!file) {
      setProof('');
      setProofName('');
      return;
    }

    const allowedTypes = [
      'image/png',
      'image/jpeg',
      'image/webp',
    ];

    if (!allowedTypes.includes(file.type)) {
      setProof('');
      setProofName('');

      setClaimMsg({
        ok: false,
        text: 'Please choose a PNG, JPG or WebP image.',
      });

      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setProof('');
      setProofName('');

      setClaimMsg({
        ok: false,
        text: 'That image is larger than 5 MB. Please send a smaller one.',
      });

      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      setProof(String(reader.result));
      setProofName(file.name);
    };

    reader.onerror = () => {
      setProof('');
      setProofName('');

      setClaimMsg({
        ok: false,
        text: 'Could not read that file.',
      });
    };

    reader.readAsDataURL(file);
  };

  /*
   * -------------------------------------------------------------------------
   * Previous subscriber claim
   * -------------------------------------------------------------------------
   */

  const submitClaim = async (e) => {
    e.preventDefault();

    if (!walletConnected || !walletAddress) {
      setClaimMsg({
        ok: false,
        text: 'Please connect your wallet first.',
      });

      return;
    }

    if (!claim.solanaAddress.trim()) {
      setClaimMsg({
        ok: false,
        text: 'Please enter the Solana wallet used for the previous payment.',
      });

      return;
    }

    if (!claim.txHash.trim()) {
      setClaimMsg({
        ok: false,
        text: 'Please enter the transaction hash.',
      });

      return;
    }

    if (!proof) {
      setClaimMsg({
        ok: false,
        text: 'Please upload a screenshot showing the previous payment.',
      });

      return;
    }

    setClaimBusy(true);
    setClaimMsg(null);

    try {
      const res = await fetch('/api/bot-claim', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          walletAddress,
          solanaAddress: claim.solanaAddress.trim(),
          txHash: claim.txHash.trim(),
          note: claim.note.trim(),
          screenshotBase64: proof,
        }),
      });

      const data = await res.json();

      if (data.success) {
        setClaimMsg({
          ok: true,
          text: data.message || 'Your claim has been submitted.',
        });

        setClaim({
          solanaAddress: '',
          txHash: '',
          note: '',
        });

        setProof('');
        setProofName('');
        setShowClaim(false);
        await fetchInfo();
      } else {
        setClaimMsg({
          ok: false,
          text: data.error || 'Could not send your claim.',
        });
      }
    } catch (error) {
      setClaimMsg({
        ok: false,
        text: 'Network error. Please try again.',
      });
    } finally {
      setClaimBusy(false);
    }
  };

  /*
   * -------------------------------------------------------------------------
   * Fetch AlgoBot account information
   * -------------------------------------------------------------------------
   */

  const fetchInfo = useCallback(async () => {
    setLoading(true);

    try {
      const url = walletConnected && walletAddress
        ? `/api/algobot-info?wallet=${encodeURIComponent(walletAddress)}`
        : '/api/algobot-info';

      const res = await fetch(url);

      if (!res.ok) {
        throw new Error(`Request failed with status ${res.status}`);
      }

      const data = await res.json();

      setInfo(data);
    } catch (error) {
      setMsg({
        type: 'error',
        text: 'Could not load AlgoBot information.',
      });
    } finally {
      setLoading(false);
    }
  }, [walletAddress, walletConnected]);

  useEffect(() => {
    fetchInfo();
  }, [fetchInfo]);

  /*
   * -------------------------------------------------------------------------
   * Start / stop bot
   * -------------------------------------------------------------------------
   */

  const toggleBot = async () => {
    if (!walletConnected || !walletAddress) {
      onConnect?.();
      return;
    }

    const currentlyRunning = Boolean(
      info?.subscription?.botRunning
    );

    setToggling(true);
    setMsg({
      type: '',
      text: '',
    });

    try {
      const res = await fetch('/api/bot-toggle', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          walletAddress,
          running: !currentlyRunning,
        }),
      });

      const data = await res.json();

      if (data.success) {
        await fetchInfo();

        setMsg({
          type: 'success',
          text: data.message ||
            (!currentlyRunning
              ? 'AlgoBot started.'
              : 'AlgoBot stopped.'),
        });
      } else {
        setMsg({
          type: 'error',
          text: data.error || 'Could not change AlgoBot status.',
        });
      }
    } catch (error) {
      setMsg({
        type: 'error',
        text: 'Network error. Please try again.',
      });
    } finally {
      setToggling(false);
    }
  };

  /*
   * -------------------------------------------------------------------------
   * Subscription
   * -------------------------------------------------------------------------
   */

  const openConfirm = () => {
    if (!walletConnected || !walletAddress) {
      onConnect?.();
      return;
    }

    setAgreed(false);

    setMsg({
      type: '',
      text: '',
    });

    setShowConfirm(true);
  };

  const closeConfirm = () => {
    if (subscribing) return;

    setShowConfirm(false);
    setAgreed(false);
  };

  const confirmSubscribe = async () => {
    if (!walletConnected || !walletAddress) {
      setMsg({
        type: 'error',
        text: 'Please connect your wallet first.',
      });

      return;
    }

    if (!agreed) {
      setMsg({
        type: 'error',
        text: 'Please confirm the subscription terms.',
      });

      return;
    }

    setSubscribing(true);

    setMsg({
      type: '',
      text: '',
    });

    try {
      const res = await fetch('/api/subscribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          walletAddress,
        }),
      });

      const data = await res.json();

      if (data.success) {
        setMsg({
          type: 'success',
          text: data.message || 'AlgoBot subscription activated.',
        });

        setShowConfirm(false);
        setAgreed(false);

        await fetchInfo();
      } else {
        setMsg({
          type: 'error',
          text: data.error || 'Could not activate the subscription.',
        });
      }
    } catch (error) {
      setMsg({
        type: 'error',
        text: 'Network error. Please try again.',
      });
    } finally {
      setSubscribing(false);
    }
  };

  /*
   * -------------------------------------------------------------------------
   * Derived values
   * -------------------------------------------------------------------------
   */

  const price = Number(info?.price ?? 100);
  const sub = info?.subscription;

  const recentTrades = Array.isArray(info?.recentTrades)
    ? info.recentTrades
    : [];

  /*
   * -------------------------------------------------------------------------
   * Helpers
   * -------------------------------------------------------------------------
   */

  const formatMoney = (value) => {
    const number = Number(value || 0);

    return `$${number.toFixed(2)}`;
  };

  const formatPercent = (value) => {
    const number = Number(value || 0);

    return `${number >= 0 ? '+' : ''}${number.toFixed(2)}%`;
  };

  const formatDate = (value) => {
    if (!value) return '—';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return '—';
    }

    return date.toLocaleDateString();
  };

  const getTradePnl = (trade) => {
    const pnl = Number(trade?.pnl);

    return Number.isFinite(pnl) ? pnl : 0;
  };

  /*
   * -------------------------------------------------------------------------
   * Render
   * -------------------------------------------------------------------------
   */

  return (
    <>
      <Head>
        <title>AlgoBot | Bitget FX Markets</title>
        <meta
          name="description"
          content="AlgoBot automated trading service."
        />
      </Head>

      {/* ------------------------------------------------------------------ */}
      {/* Hero                                                               */}
      {/* ------------------------------------------------------------------ */}

      <div
        style={{
          textAlign: 'center',
          padding: '1rem 0 2rem',
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '.5rem',
            background: 'var(--accent-bg)',
            border: '1px solid var(--border-strong)',
            borderRadius: 20,
            padding: '.35rem 1rem',
            fontSize: '.78rem',
            fontWeight: 600,
            color: 'var(--accent)',
            marginBottom: '1.25rem',
          }}
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 13 13"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M2 9.5V6.5L4.5 4L6.8 6L10.5 2"
              stroke="currentColor"
              strokeWidth="1.4"
            />
            <path
              d="M8 2H10.5V4.5"
              stroke="currentColor"
              strokeWidth="1.4"
            />
          </svg>

          Real market signals, executed automatically
        </div>

        <h1
          style={{
            fontSize: '2.1rem',
            fontWeight: 800,
            marginBottom: '.75rem',
            letterSpacing: '-0.02em',
          }}
        >
          Meet AlgoBot
        </h1>

        <p
          style={{
            color: 'var(--text2)',
            fontSize: '1rem',
            maxWidth: 560,
            margin: '0 auto',
            lineHeight: 1.6,
          }}
        >
          A momentum-based trading algorithm that watches the market
          for you and executes according to its configured strategy.
          Trades are exposed to real market conditions and can result
          in gains or losses.
        </p>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* How it works                                                       */}
      {/* ------------------------------------------------------------------ */}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns:
            'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
          marginBottom: '2rem',
        }}
      >
        {[
          {
            title: 'Reads real momentum',
            desc:
              '24-hour price movement across BTC, ETH, SOL, BNB and XRP is used as one input into the trading strategy.',
          },
          {
            title: 'Executes on the real market',
            desc:
              "Where supported by the connected exchange, trades are executed against available market liquidity rather than against Bitget FX Markets's own book.",
          },
          {
            title: 'Sized to your risk',
            desc:
              'Position size is configured as a percentage of available balance. The strategy does not require putting the entire balance into a single trade.',
          },
          {
            title: 'Transparent activity',
            desc:
              'Executed trades are logged with their direction, result and available signal information so performance can be reviewed rather than inferred from a headline win rate.',
          },
        ].map((feature, index) => (
          <div
            key={index}
            className="card"
          >
            <div
              style={{
                fontWeight: 700,
                marginBottom: '.4rem',
                fontSize: '.92rem',
              }}
            >
              {feature.title}
            </div>

            <div
              style={{
                color: 'var(--text2)',
                fontSize: '.82rem',
                lineHeight: 1.5,
              }}
            >
              {feature.desc}
            </div>
          </div>
        ))}
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Pricing / subscription                                             */}
      {/* ------------------------------------------------------------------ */}

      <div
        className="card"
        style={{
          maxWidth: 480,
          margin: '0 auto 2rem',
          textAlign: 'center',
        }}
      >
        {loading ? (
          <div className="empty-state">
            Loading...
          </div>
        ) : sub?.active ? (
          <>
            <div
              style={{
                color: 'var(--accent)',
                fontWeight: 700,
                fontSize: '1.1rem',
                marginBottom: '.5rem',
              }}
            >
              ✓ AlgoBot is active on your account
            </div>

            <div
              style={{
                color: 'var(--text2)',
                fontSize: '.85rem',
                marginBottom: '1.25rem',
              }}
            >
              Active until {formatDate(sub.expiresAt)}
            </div>

            {/* Bot status */}
            <div
              style={{
                background: sub.botRunning
                  ? 'var(--accent-bg)'
                  : 'var(--surface)',
                border:
                  '1px solid var(--border-strong)',
                borderRadius: 10,
                padding: '1rem',
                marginBottom: '1rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '1rem',
              }}
            >
              <div style={{ textAlign: 'left' }}>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: '.9rem',
                    color: sub.botRunning
                      ? 'var(--accent)'
                      : 'var(--text)',
                  }}
                >
                  {sub.botRunning
                    ? '● Running'
                    : '○ Stopped'}
                </div>

                <div
                  style={{
                    fontSize: '.72rem',
                    color: 'var(--text3)',
                    marginTop: '.25rem',
                  }}
                >
                  {sub.botRunning
                    ? 'Trading automatically according to the configured strategy'
                    : 'Subscribed, but not placing trades right now'}
                </div>
              </div>

              <button
                type="button"
                className={
                  `btn ${
                    sub.botRunning
                      ? 'btn-sell'
                      : 'btn-buy'
                  }`
                }
                disabled={toggling}
                onClick={toggleBot}
              >
                {toggling
                  ? '...'
                  : sub.botRunning
                    ? 'Stop'
                    : 'Start'}
              </button>
            </div>

            <button
              type="button"
              className="btn btn-secondary btn-full"
              onClick={openConfirm}
              disabled={subscribing}
            >
              Extend another 30 days — {formatMoney(price)} USDT
            </button>
          </>
        ) : (
          <>
            <div
              style={{
                fontSize: '2.2rem',
                fontWeight: 800,
                marginBottom: '.25rem',
              }}
            >
              {formatMoney(price)}
              <span
                style={{
                  fontSize: '1rem',
                  fontWeight: 600,
                  color: 'var(--text2)',
                }}
              >
                /month
              </span>
            </div>

            <div
              style={{
                color: 'var(--text2)',
                fontSize: '.82rem',
                marginBottom: '1.5rem',
                lineHeight: 1.5,
              }}
            >
              Charged from your account balance.
              Cancel anytime. Trading results are not
              guaranteed and the current subscription period
              is non-refundable.
            </div>

            <button
              type="button"
              className="btn btn-primary btn-full"
              onClick={openConfirm}
              disabled={subscribing}
            >
              {walletConnected
                ? 'Subscribe to AlgoBot'
                : 'Sign up to subscribe'}
            </button>
          </>
        )}

        {msg.text && (
          <div
            style={{
              marginTop: '1rem',
              padding: '.65rem .9rem',
              borderRadius: 8,
              fontSize: '.8rem',
              background:
                msg.type === 'error'
                  ? 'var(--danger-bg)'
                  : 'var(--accent-bg)',
              color:
                msg.type === 'error'
                  ? 'var(--danger)'
                  : 'var(--accent)',
            }}
          >
            {msg.text}
          </div>
        )}
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Account summary                                                    */}
      {/* ------------------------------------------------------------------ */}

      {sub?.active && (
        <div
          className="card"
          style={{
            maxWidth: 560,
            margin: '0 auto 2rem',
          }}
        >
          <div
            style={{
              fontWeight: 700,
              marginBottom: '.9rem',
              fontSize: '.9rem',
            }}
          >
            Account summary
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns:
                'repeat(auto-fit, minmax(140px, 1fr))',
              gap: '.7rem',
            }}
          >
            <div
              style={{
                padding: '.8rem',
                background: 'var(--surface)',
                border:
                  '1px solid var(--border)',
                borderRadius: 8,
              }}
            >
              <div
                style={{
                  fontSize: '.7rem',
                  color: 'var(--text3)',
                  marginBottom: '.25rem',
                }}
              >
                Status
              </div>

              <div
                style={{
                  fontWeight: 700,
                  fontSize: '.88rem',
                }}
              >
                {sub.botRunning
                  ? 'Running'
                  : 'Stopped'}
              </div>
            </div>

            <div
              style={{
                padding: '.8rem',
                background: 'var(--surface)',
                border:
                  '1px solid var(--border)',
                borderRadius: 8,
              }}
            >
              <div
                style={{
                  fontSize: '.7rem',
                  color: 'var(--text3)',
                  marginBottom: '.25rem',
                }}
              >
                Subscription
              </div>

              <div
                style={{
                  fontWeight: 700,
                  fontSize: '.88rem',
                }}
              >
                30 days
              </div>
            </div>

            {info?.balance != null && (
              <div
                style={{
                  padding: '.8rem',
                  background: 'var(--surface)',
                  border:
                    '1px solid var(--border)',
                  borderRadius: 8,
                }}
              >
                <div
                  style={{
                    fontSize: '.7rem',
                    color: 'var(--text3)',
                    marginBottom: '.25rem',
                  }}
                >
                  Balance
                </div>

                <div
                  className="mono"
                  style={{
                    fontWeight: 700,
                    fontSize: '.88rem',
                  }}
                >
                  {formatMoney(info.balance)}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* Previous subscriber promotion                                      */}
      {/* ------------------------------------------------------------------ */}

      <div
        className="card"
        style={{
          maxWidth: 480,
          margin: '0 auto 2rem',
          border:
            '1px solid var(--border-strong)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '.5rem',
            marginBottom: '.4rem',
          }}
        >
          <span
            style={{
              background: 'var(--accent-bg)',
              color: 'var(--accent)',
              borderRadius: 20,
              padding: '.15rem .6rem',
              fontSize: '.7rem',
              fontWeight: 700,
            }}
          >
            LIMITED TIME
          </span>

          <div
            style={{
              fontWeight: 700,
              fontSize: '.95rem',
            }}
          >
            Subscribed to AlgoBot before?
          </div>
        </div>

        <p
          style={{
            color: 'var(--text2)',
            fontSize: '.85rem',
            lineHeight: 1.55,
            margin: '0 0 .9rem',
          }}
        >
          If you paid for AlgoBot on Bitget FX Markets
          before it was taken offline, claim your{' '}
          <strong>first month free</strong>. Send the
          Solana wallet you paid from, the transaction
          hash, and a screenshot as proof. Claims are
          reviewed manually.
        </p>

        {walletConnected && info?.claim?.status === 'rejected' && (
          <div className="alert alert-danger">
            Your previous claim was not approved
            {info.claim.rejectionReason ? `: ${info.claim.rejectionReason}` : '.'}
            {' '}You can send a new one.
          </div>
        )}

        {!walletConnected ? (
          <button
            type="button"
            className="btn btn-secondary btn-full"
            onClick={onConnect}
          >
            Sign in to claim
          </button>
        ) : info?.claim?.status === 'pending' ? (
          <div className="alert alert-info" style={{ marginBottom: 0 }}>
            Your claim{info.claim.submittedAt ? ` from ${formatDate(info.claim.submittedAt)}` : ''} is being reviewed.
            Your free month will appear on this page once it is approved.
          </div>
        ) : info?.claim?.status === 'approved' ? (
          <div className="alert alert-success" style={{ marginBottom: 0 }}>
            Your free month has been granted
            {info.claim.grantedUntil ? ` — AlgoBot is active until ${formatDate(info.claim.grantedUntil)}` : ''}.
          </div>
        ) : !showClaim ? (
          <button
            type="button"
            className="btn btn-secondary btn-full"
            onClick={() => {
              setShowClaim(true);
              setClaimMsg(null);
            }}
          >
            Claim my free month
          </button>
        ) : (
          <form onSubmit={submitClaim}>
            <div className="input-label">
              Solana wallet you paid from
            </div>

            <input
              className="input mono"
              placeholder="Paste the address from Phantom"
              value={claim.solanaAddress}
              onChange={(e) =>
                setClaim({
                  ...claim,
                  solanaAddress: e.target.value,
                })
              }
              required
              style={{
                marginBottom: '.7rem',
              }}
            />

            <div className="input-label">
              Transaction hash of your old payment
            </div>

            <input
              className="input mono"
              placeholder="Paste the transaction signature"
              value={claim.txHash}
              onChange={(e) =>
                setClaim({
                  ...claim,
                  txHash: e.target.value,
                })
              }
              required
              style={{
                marginBottom: '.7rem',
              }}
            />

            <div className="input-label">
              Screenshot showing the payment
            </div>

            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={pickProof}
              style={{
                marginBottom: '.3rem',
              }}
            />

            {proofName && (
              <div
                style={{
                  fontSize: '.75rem',
                  color: 'var(--accent)',
                  marginBottom: '.5rem',
                }}
              >
                ✓ {proofName}
              </div>
            )}

            <div className="input-label">
              Anything else we should know (optional)
            </div>

            <textarea
              className="input"
              rows={2}
              maxLength={300}
              value={claim.note}
              onChange={(e) =>
                setClaim({
                  ...claim,
                  note: e.target.value,
                })
              }
              style={{
                marginBottom: '.7rem',
              }}
            />

            <div
              style={{
                fontSize: '.72rem',
                color: 'var(--text3)',
                lineHeight: 1.5,
                marginBottom: '.8rem',
              }}
            >
              If approved, AlgoBot is free for 30 days
              on this account. After the free period,
              the normal {formatMoney(price)} subscription
              applies according to the subscription terms.
              You can cancel before the renewal.
            </div>

            {claimMsg && (
              <div
                style={{
                  marginBottom: '.7rem',
                  padding: '.6rem .8rem',
                  borderRadius: 8,
                  fontSize: '.8rem',
                  background: claimMsg.ok
                    ? 'var(--accent-bg)'
                    : 'var(--danger-bg)',
                  color: claimMsg.ok
                    ? 'var(--accent)'
                    : 'var(--danger)',
                }}
              >
                {claimMsg.text}
              </div>
            )}

            <div
              style={{
                display: 'flex',
                gap: '.6rem',
              }}
            >
              <button
                type="button"
                className="btn btn-secondary btn-full"
                onClick={() => {
                  setShowClaim(false);
                  setClaimMsg(null);
                }}
                disabled={claimBusy}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="btn btn-primary btn-full"
                disabled={claimBusy || !proof}
              >
                {claimBusy
                  ? 'Sending...'
                  : 'Send claim'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Recent activity                                                    */}
      {/* ------------------------------------------------------------------ */}

      {recentTrades.length > 0 && (
        <div
          style={{
            maxWidth: 560,
            margin: '0 auto 2rem',
          }}
        >
          <div
            style={{
              fontWeight: 700,
              marginBottom: '.75rem',
              fontSize: '.9rem',
            }}
          >
            Recent AlgoBot activity
          </div>

          <div
            className="card"
            style={{
              padding: 0,
              overflow: 'hidden',
            }}
          >
            {recentTrades.map((trade, index) => {
              const pnl = getTradePnl(trade);
              const isProfit = pnl >= 0;

              return (
                <div
                  key={
                    trade.id ??
                    trade.tradeId ??
                    index
                  }
                  style={{
                    display: 'flex',
                    justifyContent:
                      'space-between',
                    alignItems: 'center',
                    gap: '1rem',
                    padding: '.75rem 1rem',
                    borderBottom:
                      index <
                      recentTrades.length - 1
                        ? '1px solid var(--border)'
                        : 'none',
                  }}
                >
                  <div
                    style={{
                      minWidth: 0,
                    }}
                  >
                    <div
                      style={{
                        fontSize: '.85rem',
                        fontWeight: 600,
                      }}
                    >
                      {trade.direction === 'buy'
                        ? '▲'
                        : '▼'}{' '}
                      {trade.symbol || 'Unknown'}
                    </div>

                    <div
                      style={{
                        fontSize: '.72rem',
                        color: 'var(--text3)',
                        marginTop: '.2rem',
                        lineHeight: 1.4,
                      }}
                    >
                      {trade.signalReason ||
                        'Signal information unavailable'}
                    </div>

                    {trade.executedAt && (
                      <div
                        style={{
                          fontSize: '.68rem',
                          color: 'var(--text3)',
                          marginTop: '.2rem',
                        }}
                      >
                        {formatDate(
                          trade.executedAt
                        )}
                      </div>
                    )}
                  </div>

                  <div
                    className="mono"
                    style={{
                      fontWeight: 700,
                      color: isProfit
                        ? 'var(--accent)'
                        : 'var(--danger)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {isProfit ? '+' : ''}
                    {formatMoney(pnl)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* Empty activity state                                               */}
      {/* ------------------------------------------------------------------ */}

      {!loading &&
        sub?.active &&
        recentTrades.length === 0 && (
          <div
            className="card"
            style={{
              maxWidth: 560,
              margin: '0 auto 2rem',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                fontWeight: 700,
                marginBottom: '.4rem',
              }}
            >
              No recent trades
            </div>

            <div
              style={{
                color: 'var(--text2)',
                fontSize: '.8rem',
                lineHeight: 1.5,
              }}
            >
              No executed AlgoBot trades are currently
              available for this account.
            </div>
          </div>
        )}

      {/* ------------------------------------------------------------------ */}
      {/* Risk disclaimer                                                    */}
      {/* ------------------------------------------------------------------ */}

      <div
        style={{
          maxWidth: 560,
          margin: '0 auto',
          fontSize: '.75rem',
          color: 'var(--text3)',
          textAlign: 'center',
          lineHeight: 1.6,
        }}
      >
        AlgoBot trades based on market data and actual
        execution conditions. Past performance, win rate,
        individual trade results, or simulated results do
        not guarantee future results. Trading carries a
        risk of loss, including loss of a substantial
        portion of your capital.

        {' '}

        See our{' '}
        <a
          href="/risk-disclaimer"
          style={{
            color: 'var(--accent)',
          }}
        >
          Risk Disclaimer
        </a>{' '}
        before subscribing.
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Subscription confirmation modal                                    */}
      {/* ------------------------------------------------------------------ */}

      {showConfirm && (
        <div
          className="modal-overlay"
          onClick={() => {
            if (!subscribing) {
              closeConfirm();
            }
          }}
        >
          <div
            className="modal"
            style={{
              maxWidth: 440,
            }}
            onClick={(e) =>
              e.stopPropagation()
            }
          >
            <div className="modal-hd">
              <div className="modal-title">
                Confirm Subscription
              </div>
            </div>

            <div className="modal-body">
              {/* Product summary */}
              <div
                style={{
                  display: 'flex',
                  justifyContent:
                    'space-between',
                  alignItems: 'center',
                  gap: '1rem',
                  padding: '1rem',
                  background:
                    'var(--surface)',
                  border:
                    '1px solid var(--border)',
                  borderRadius: 10,
                  marginBottom: '1.25rem',
                }}
              >
                <div>
                  <div
                    style={{
                      fontWeight: 700,
                      fontSize: '.95rem',
                    }}
                  >
                    AlgoBot
                  </div>

                  <div
                    style={{
                      fontSize: '.75rem',
                      color: 'var(--text3)',
                      marginTop: '.2rem',
                    }}
                  >
                    30-day access with automated
                    trading available while active
                  </div>
                </div>

                <div
                  className="mono"
                  style={{
                    fontSize: '1.3rem',
                    fontWeight: 800,
                    color: 'var(--accent)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {formatMoney(price)}
                  <span
                    style={{
                      fontSize: '.8rem',
                      color: 'var(--text3)',
                    }}
                  >
                    /mo
                  </span>
                </div>
              </div>

              {/* Billing agreement */}
              <label
                style={{
                  display: 'flex',
                  alignItems:
                    'flex-start',
                  gap: '.6rem',
                  fontSize: '.78rem',
                  color: 'var(--text2)',
                  marginBottom: '1rem',
                  cursor: 'pointer',
                  lineHeight: 1.5,
                }}
              >
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(e) =>
                    setAgreed(
                      e.target.checked
                    )
                  }
                  style={{
                    marginTop: 2,
                  }}
                />

                <span>
                  I agree to be charged{' '}
                  <strong>
                    {formatMoney(price)} USDT
                  </strong>{' '}
                  from my account balance now,
                  and again every 30 days until
                  I cancel.
                </span>
              </label>

              {/* Trading-risk acknowledgement */}
              <div
                style={{
                  padding: '.7rem .8rem',
                  marginBottom: '1.25rem',
                  borderRadius: 8,
                  background:
                    'var(--surface)',
                  border:
                    '1px solid var(--border)',
                  color: 'var(--text3)',
                  fontSize: '.72rem',
                  lineHeight: 1.5,
                }}
              >
                Subscription provides access to
                the AlgoBot service. It does not
                guarantee profits or a particular
                win rate. Automated trading can
                lose money.
              </div>

              {msg.type === 'error' && (
                <div
                  style={{
                    marginBottom: '1rem',
                    padding: '.65rem .9rem',
                    borderRadius: 8,
                    fontSize: '.8rem',
                    background:
                      'var(--danger-bg)',
                    color:
                      'var(--danger)',
                  }}
                >
                  {msg.text}
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  gap: '.6rem',
                }}
              >
                <button
                  type="button"
                  className="btn btn-secondary btn-full"
                  onClick={closeConfirm}
                  disabled={subscribing}
                >
                  Cancel
                </button>

                <button
                  type="button"
                  className="btn btn-primary btn-full"
                  onClick={confirmSubscribe}
                  disabled={
                    !agreed ||
                    subscribing
                  }
                >
                  {subscribing
                    ? 'Processing...'
                    : 'Proceed to Subscribe'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}