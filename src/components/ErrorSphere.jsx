import "./ErrorSphere.css";

export default function ErrorSphere() {
  return (
    <svg
      aria-hidden="true"
      className="not-found-sphere"
      viewBox="0 0 100 100"
      fill="none"
    >
      <defs>
        <radialGradient id="sphere-dots" cx="32%" cy="24%" r="74%">
          <stop offset="0" stopColor="#111827" />
          <stop offset="0.42" stopColor="#4b5563" />
          <stop offset="1" stopColor="#c5c9ce" />
        </radialGradient>
        <pattern
          id="sphere-pattern"
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="1.5" cy="1.5" r="1.35" fill="url(#sphere-dots)" />
        </pattern>
        <mask id="sphere-mask">
          <circle cx="50" cy="50" r="44" fill="white" />
        </mask>
      </defs>
      <circle
        cx="50"
        cy="50"
        r="44"
        fill="url(#sphere-pattern)"
        mask="url(#sphere-mask)"
      />
      <ellipse
        cx="39"
        cy="30"
        rx="18"
        ry="10"
        fill="white"
        opacity="0.16"
        transform="rotate(-35 39 30)"
      />
    </svg>
  );
}
