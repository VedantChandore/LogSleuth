import mongoose from "mongoose";
import { createApp } from "./app.ts";
await mongoose.connect(
  process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/logsleuth",
);
createApp().listen(
  Number(process.env.PORT || 4173),
  process.env.HOST || "127.0.0.1",
  () => console.log("LogSleuth listening on port", process.env.PORT || 4173),
);
import { wake } from "./jobs.ts";
wake();
setInterval(() => wake(), 3000).unref();
