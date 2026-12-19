import React from 'react';

/**
 * Honest zero-cost notice shown instead of billing / generation features
 * that needed the old paid server backend. Nothing here fakes a result.
 */
export function ZeroCostNotice({
  title,
  message,
  onClose,
}: {
  title: string;
  message: string;
  onClose: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-label={title}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(0,0,0,0.65)',
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        style={{
          maxWidth: 440,
          width: '100%',
          borderRadius: 16,
          border: '1px solid rgba(255,255,255,0.14)',
          background: '#141414',
          color: '#f5f5f5',
          padding: 24,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ fontSize: 17, fontWeight: 700, marginBottom: 8 }}>{title}</div>
        <p style={{ fontSize: 14, lineHeight: 1.55, color: '#c9c9c9', margin: 0 }}>
          {message}
        </p>
        <button
          type="button"
          onClick={onClose}
          style={{
            marginTop: 18,
            borderRadius: 10,
            border: '1px solid rgba(255,255,255,0.2)',
            background: '#262626',
            color: '#fff',
            padding: '9px 18px',
            fontSize: 14,
            cursor: 'pointer',
          }}
        >
          Got it
        </button>
      </div>
    </div>
  );
}

export function ZeroCostStudioBanner({ feature }: { feature: string }) {
  return (
    <div
      role="note"
      style={{
        position: 'fixed',
        top: 12,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 95,
        maxWidth: 'min(92vw, 560px)',
        borderRadius: 12,
        border: '1px solid rgba(255,193,7,0.45)',
        background: 'rgba(38,30,4,0.94)',
        color: '#ffe9a8',
        padding: '10px 14px',
        fontSize: 13,
        lineHeight: 1.45,
        textAlign: 'center',
        pointerEvents: 'none',
      }}
    >
      Zero-cost mode: {feature} generation needed the old paid server and is
      unavailable. Local editing still works; nothing is sent to a server.
    </div>
  );
}
