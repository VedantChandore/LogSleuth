import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import mongoose from "mongoose";
import { z } from "zod";
const hash = promisify(scrypt);
const User = mongoose.model(
  "User",
  new mongoose.Schema({
    name: { type: String, unique: true, required: true },
    salt: String,
    digest: String,
  }),
);
const Session = mongoose.model(
  "Session",
  new mongoose.Schema({
    token: { type: String, unique: true },
    owner: String,
    name: String,
    expires: { type: Date, expires: 0 },
  }),
);
export const accounts = Router();
accounts.use(async (req, res, next) => {
  const raw = req.headers.cookie?.match(
    /(?:^|; *)account=([a-f0-9]{64})(?:;|$)/,
  )?.[1];
  if (raw) {
    const token = createHash("sha256").update(raw).digest("hex");
    const session = await Session.findOne({
      token,
      expires: { $gt: new Date() },
    });
    if (session)
      Object.assign(res.locals, {
        owner: session.owner,
        name: session.name,
        token,
      });
  }
  next();
});
accounts.post("/auth/logout", async (_, res) => {
  if (res.locals.token) await Session.deleteOne({ token: res.locals.token });
  res.clearCookie("account");
  res.clearCookie("ls");
  res.sendStatus(204);
});
accounts.post(
  ["/auth/register", "/auth/login"],
  rateLimit({ limit: 15, windowMs: 60000 }),
  async (req, res) => {
    const data = z
      .object({
        name: z
          .string()
          .trim()
          .toLowerCase()
          .regex(/^[a-z0-9_.-]{3,40}$/),
        password: z.string().min(10).max(128),
      })
      .safeParse(req.body);
    if (!data.success) {
      res.status(400).json({
        error:
          "Use a 3–40 character username and at least 10 password characters.",
      });
      return;
    }
    const { name, password } = data.data;
    let user = await User.findOne({ name });
    const salt = user?.salt || randomBytes(16).toString("hex");
    const digest = (await hash(password, salt, 64)) as Buffer;
    if (req.path.endsWith("register")) {
      try {
        user = await User.create({
          name,
          salt,
          digest: digest.toString("hex"),
        });
      } catch (e) {
        if ((e as any).code !== 11000) throw e;
        res.status(409).json({ error: "Username unavailable." });
        return;
      }
    } else if (
      !user?.digest ||
      !timingSafeEqual(digest, Buffer.from(user.digest, "hex"))
    ) {
      res.status(401).json({ error: "Invalid credentials." });
      return;
    }
    const value = randomBytes(32).toString("hex");
    await Session.create({
      token: createHash("sha256").update(value).digest("hex"),
      owner: user.id,
      name,
      expires: new Date(Date.now() + 86400000),
    });
    res
      .cookie("account", value, {
        httpOnly: true,
        sameSite: "strict",
        secure: req.secure,
        maxAge: 86400000,
      })
      .json({ name });
  },
);
