export default function DashboardLoading() {
  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 14,
        background: "var(--on-accent)",
      }} 
    >
      <div
        style={{
          width: 34,
          height: 34,
          borderRadius: "50%",
          border: "2.5px solid rgba(var(--tint-rgb), 0.12)",
          borderTopColor: "var(--line)",
          animation: "spin 0.8s linear infinite",
        }}
      />
      <div style={{ fontSize: 13, color: "var(--muted)" }}>Préparation de ton projet...</div>
      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}
