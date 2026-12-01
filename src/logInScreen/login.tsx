import { useState } from "react";
import type { SubmitEvent } from "react";

interface LoginResult {
  valid: boolean;
  userId: number | undefined;
  role: "teacher" | "student" | undefined;
}

// Straight stems grow independently; these bend/terminal shapes keep their size.
const gold = "#f2b000";
const blue = "#1d5fae";
// Curated routes stay stable while typing or re-rendering the login form.
type CircuitChannel = {
  color: string; y: number; path: string; endX: number; endY: number;
  junction?: { x: number; y: number };
};
const circuitChannels: CircuitChannel[] = [
  { color: gold, y: 8, path: "M 0 8 H 18 L 42 32 H 68", endX: 68, endY: 32 },
  { color: blue, y: 26, path: "M 0 26 H 24 L 40 42 H 62", endX: 62, endY: 42 },
  { color: gold, y: 46, path: "M 0 46 H 26 L 42 62 H 58", endX: 58, endY: 62 },
  { color: blue, y: 12, path: "M 0 12 H 28 V 28 H 62", endX: 62, endY: 28 },
  { color: gold, y: 34, path: "M 0 34 H 12 L 34 12 H 58", endX: 58, endY: 12 },
  { color: gold, y: 60, path: "M 0 60 H 20 V 40 H 54", endX: 54, endY: 40 },
  { color: blue, y: 20, path: "M 0 20 H 16 L 48 52 H 66", endX: 66, endY: 52 },
  { color: gold, y: 42, path: "M 0 42 H 36 L 60 66", endX: 60, endY: 66 },
  { color: blue, y: 64, path: "M 0 64 H 8 L 16 72 H 40", endX: 40, endY: 72 },
  { color: blue, y: 68, path: "M 0 68 H 10 V 54 H 26", endX: 26, endY: 54 },
  { color: gold, y: 10, path: "M 0 10 H 24 V 28 H 64 M 24 10 V 4 H 44", endX: 64, endY: 28, junction: { x: 24, y: 10 } },
  { color: blue, y: 48, path: "M 0 48 H 10 L 30 68 H 62", endX: 62, endY: 68 },
  { color: blue, y: 8, path: "M 0 8 H 40 L 60 28 H 70", endX: 70, endY: 28 },
  { color: gold, y: 50, path: "M 0 50 H 22 L 42 70 H 68", endX: 68, endY: 70 },
  { color: blue, y: 8, path: "M 0 8 H 40 L 56 24 H 70", endX: 70, endY: 24 },
  { color: gold, y: 44, path: "M 0 44 H 68 M 36 44 V 60 H 54", endX: 68, endY: 44, junction: { x: 36, y: 44 } },
  { color: blue, y: 56, path: "M 0 56 H 28 L 44 40 H 68", endX: 68, endY: 40 },
  { color: blue, y: 12, path: "M 0 12 H 34 L 60 38 H 72", endX: 72, endY: 38 },
  { color: gold, y: 58, path: "M 0 58 H 8 V 74 H 68", endX: 68, endY: 74 },
  { color: gold, y: 18, path: "M 0 18 H 38 L 54 34 H 72", endX: 72, endY: 34 },
  { color: blue, y: 38, path: "M 0 38 H 62", endX: 62, endY: 38 },
  { color: gold, y: 70, path: "M 0 70 H 32 L 48 54 H 70", endX: 70, endY: 54 },
  { color: blue, y: 30, path: "M 0 30 H 44 V 46 H 62", endX: 62, endY: 46 },
  { color: gold, y: 4, path: "M 0 4 H 72", endX: 72, endY: 4 },
  { color: blue, y: 74, path: "M 0 74 H 40 L 56 58 H 68", endX: 68, endY: 58 },
];
// Each route has its own reach and vertical offset, rather than a shared bus end.
type Decoration = { position: string; channels: [channel: number, reach: number, offset: number][] };
const loginDecorations: Decoration[] = [
  { position: "top-left", channels: [[0, 100, 0], [19, 61, 9], [6, 81, 4], [2, 31, 18], [20, 48, 2], [8, 92, 22], [4, 22, 5]] },
  { position: "top-right", channels: [[12, 89, 5], [7, 47, 0], [21, 100, 22], [9, 26, 12], [23, 68, 15], [16, 36, 3]] },
  { position: "middle-left", channels: [[10, 100, 0], [11, 39, 18], [22, 73, 7], [5, 55, 22]] },
  { position: "middle-right", channels: [[3, 58, 0], [13, 100, 13], [19, 29, 22], [8, 80, 8]] },
  { position: "lower-left", channels: [[14, 32, 4], [15, 100, 18], [24, 68, 0], [2, 84, 9]] },
  { position: "lower-right", channels: [[4, 100, 8], [16, 44, 22], [20, 77, 0], [1, 27, 15]] },
  { position: "bottom-left", channels: [[5, 79, 0], [17, 100, 18], [21, 24, 8], [22, 53, 22], [3, 38, 4]] },
  { position: "bottom-right", channels: [[0, 100, 4], [1, 25, 0], [18, 70, 20], [24, 43, 11], [23, 87, 22], [6, 56, 7]] },
];

function Login() {
  const [username, setUsername] = useState<string>("");
  const [password, setPassword] = useState<string>("");

  const [error, setError] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);

  async function userSearch(
    username: string,
    password: string
  ): Promise<LoginResult> {
    const response = await fetch(
      "http://localhost:5001/api/login",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          username,
          password,
        }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return {
        valid: false,
        userId: undefined,
        role: undefined,
      };
    }

    const validRole =
      data.role === "teacher" ||
      data.role === "student";

    return {
      valid:
        typeof data.userId === "number" &&
        validRole,

      userId:
        typeof data.userId === "number"
          ? data.userId
          : undefined,

      role:
        validRole
          ? data.role
          : undefined,
    };
  }

  async function handleSubmit(
    event: SubmitEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault();

    setError("");
    setLoading(true);

    try {
      const data = await userSearch(
        username,
        password
      );

      if (
        data.valid &&
        data.userId !== undefined &&
        data.role
      ) {
        const userId = data.userId;
        const role = data.role;

        console.log("Login successful!");
        console.log("User ID:", userId);
        console.log("Role:", role);

        sessionStorage.setItem(
          "userId",
          String(userId)
        );

        sessionStorage.setItem(
          "role",
          role
        );

        localStorage.setItem(
          "username",
          username
        );

        localStorage.setItem(
          "userId",
          String(userId)
        );

        if (role === "teacher") {
          window.location.href =
            "/teacher-dashboard";
        } else {
          window.location.href =
            "/dashboard";
        }
      } else {
        setError(
          "Invalid username or password"
        );
      }
    } catch (error) {
      console.error(
        "Login error:",
        error
      );

      setError(
        "Cannot connect to backend server"
      );
    } finally {
      setLoading(false);
    }
  }

  return (

    <div className="login-container">
<div className="login-decorations" aria-hidden="true">
  {loginDecorations.map(({ position, channels }) => (
    <div
      key={position}
      className={`login-trace login-trace--${position}`}
    >
      {channels.map(([index, reach, offset]) => {
        const {
          color,
          y,
          path,
          endX,
          endY,
          junction,
        } = circuitChannels[index]!;

        return (
          <div
            key={index}
            className="login-trace-route"
            style={{
              width: `${reach}%`,
              top: `${offset}px`,
            }}
          >
            <svg
              className="login-trace-stems"
              focusable="false"
            >
              <line
                x1="0"
                x2="100%"
                y1={`${(y / 80) * 100}%`}
                y2={`${(y / 80) * 100}%`}
                stroke={color}
                strokeWidth="2"
              />
            </svg>

            <svg
              className="login-trace-tip"
              viewBox="0 0 80 80"
              preserveAspectRatio="xMidYMid meet"
              focusable="false"
            >
              <g
                stroke={color}
                strokeWidth="2"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path
                  d={path}
                  vectorEffect="non-scaling-stroke"
                />

                {junction && (
                  <circle
                    cx={junction.x}
                    cy={junction.y}
                    r="2.25"
                    fill={color}
                    stroke="none"
                  />
                )}

                <circle
                  cx={endX}
                  cy={endY}
                  r="4.5"
                  fill="#1e1e24"
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            </svg>
          </div>
        );
      })}
    </div>
  ))}
</div>

<div className="login-content">
  <div className="login-logo-frame">
    <img
      className="login-logo"
      src="/CircuitEDU.png"
      alt="CircuitEDU Logo"
    />
  </div>
      <form
        className="login-form"
        onSubmit={handleSubmit}
      >
        <input
          type="text"
          placeholder="Enter Username"
          aria-label="Username"
          autoComplete="username"
          value={username}
          onChange={(event) =>
            setUsername(
              event.target.value
            )
          }
          required
        />

        <input
          type="password"
          placeholder="Enter Password"
          aria-label="Password"
          autoComplete="current-password"
          value={password}
          onChange={(event) =>
            setPassword(
              event.target.value
            )
          }
          required
        />

        <button
          type="submit"
          disabled={loading}
        >
          {loading
            ? "Logging in..."
            : "Log In"}
        </button>

        {error && <p role="alert">{error}</p>}
      </form>
      </div>
    </div>
  );
}

export default Login;
