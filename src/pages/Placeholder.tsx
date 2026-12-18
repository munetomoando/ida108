export default function Placeholder({ title }: { title: string }) {
  return (
    <section>
      <h1>{title}</h1>
      <p className="muted">このページは準備中です。</p>
    </section>
  );
}
