import crypto from "node:crypto";
import express, { type Request, type Response } from "express";
import { fileURLToPath } from "node:url";
import type { ServerOptions } from "./types.js";

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

interface WebhookPayload {
  entry?: Array<{
    changes?: Array<{
      value?: {
        messages?: Array<{
          id?: string;
          text?: { body?: string };
        }>;
      };
    }>;
  }>;
}

export function createServer({
  handleMessage,
  pairingStore,
  verifyToken,
  appSecret,
}: ServerOptions) {
  const app = express();

  app.use(
    express.json({
      verify: (req: RawBodyRequest, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );

  app.get("/api/status", (_req: Request, res: Response) => {
    res.json({
      ok: true,
      bot: "hopechat",
      cloudApiPairingCodesSupported: false,
      pairing: pairingStore.snapshot(),
    });
  });

  app.post("/api/pair/request", (req: Request, res: Response) => {
    const phone = String(req.body?.phone ?? "").trim();
    if (!phone) {
      res.status(400).json({ error: "phone is required" });
      return;
    }
    res.json(pairingStore.createChallenge(phone));
  });

  app.post("/api/pair/verify", (req: Request, res: Response) => {
    const challengeId = String(req.body?.challengeId ?? "");
    const code = String(req.body?.code ?? "");
    const verified = pairingStore.verify(challengeId, code);
    if (!verified) {
      res.status(400).json({ error: "invalid or expired code" });
      return;
    }
    res.json({ ok: true, session: verified });
  });

  app.get("/webhook", (req: Request, res: Response) => {
    if (
      req.query["hub.mode"] === "subscribe" &&
      req.query["hub.verify_token"] === verifyToken
    ) {
      res.status(200).send(String(req.query["hub.challenge"] ?? ""));
      return;
    }
    res.sendStatus(403);
  });

  app.post("/webhook", async (req: RawBodyRequest, res: Response) => {
    if (appSecret) {
      const sig = req.get("x-hub-signature-256") ?? "";
      const expected =
        "sha256=" +
        crypto
          .createHmac("sha256", appSecret)
          .update(req.rawBody ?? Buffer.alloc(0))
          .digest("hex");
      const sigBuf = Buffer.from(sig);
      const expBuf = Buffer.from(expected);
      if (
        sigBuf.length !== expBuf.length ||
        !crypto.timingSafeEqual(sigBuf, expBuf)
      ) {
        res.sendStatus(401);
        return;
      }
    }

    const body = req.body as WebhookPayload | undefined;
    const msg = body?.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
    const reply = msg?.text?.body ? await handleMessage(msg.text.body) : null;
    res.status(200).json({ received: true, reply });
  });

  app.use(express.static(fileURLToPath(new URL("../public", import.meta.url))));
  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: "Not Found" });
  });

  return app;
}
