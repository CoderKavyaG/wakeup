import https from "https";
import fs from "fs";
import path from "path";

export interface AgentResponse {
  ok: boolean;
  status: number;
  json: () => Promise<any>;
  text: () => Promise<string>;
}

function getAgentDir(): string {
  return path.join(process.cwd(), "wakeup-agent");
}

function getAgentSecret(): string {
  try {
    return fs.readFileSync(path.join(getAgentDir(), ".agent-secret"), "utf-8").trim();
  } catch {
    return "";
  }
}

export function getActiveAgentPort(): number {
  try {
    const portFilePath = path.join(getAgentDir(), "active-port.json");
    if (fs.existsSync(portFilePath)) {
      const data = JSON.parse(fs.readFileSync(portFilePath, "utf8"));
      if (data && typeof data.port === "number") {
        return data.port;
      }
    }
  } catch {}
  return 3131;
}

export function agentFetch(
  actionPath: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: any;
    timeoutMs?: number;
  } = {}
): Promise<AgentResponse> {
  const activePort = getActiveAgentPort();
  const normalizedPath = actionPath.startsWith("/") ? actionPath : `/${actionPath}`;
  const url = new URL(`https://127.0.0.1:${activePort}${normalizedPath}`);

  return new Promise((resolve, reject) => {
    const secret = getAgentSecret();
    const mergedHeaders: Record<string, string> = {
      Accept: "application/json",
      "x-wakeup-agent-secret": secret,
      ...(options.headers || {}),
    };

    let bodyStr = "";
    if (options.body !== undefined) {
      bodyStr = typeof options.body === "string" ? options.body : JSON.stringify(options.body);
      if (!mergedHeaders["Content-Type"]) {
        mergedHeaders["Content-Type"] = "application/json";
      }
      mergedHeaders["Content-Length"] = Buffer.byteLength(bodyStr).toString();
    }

    const req = https.request(
      {
        method: options.method || "GET",
        hostname: "127.0.0.1",
        port: url.port,
        path: url.pathname + url.search,
        headers: mergedHeaders,
        rejectUnauthorized: false, // Self-signed local loopback cert
        timeout: options.timeoutMs ?? 6000,
      },
      (res) => {
        let data = "";
        res.on("data", (chunk) => {
          data += chunk;
        });
        res.on("end", () => {
          resolve({
            ok: Boolean(res.statusCode && res.statusCode >= 200 && res.statusCode < 300),
            status: res.statusCode || 500,
            json: async () => JSON.parse(data),
            text: async () => data,
          });
        });
      }
    );

    req.on("timeout", () => {
      req.destroy(new Error("Agent request timed out"));
    });

    req.on("error", (err) => {
      reject(err);
    });

    if (bodyStr) {
      req.write(bodyStr);
    }
    req.end();
  });
}
