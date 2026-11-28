// One MongoDB connection, reused between requests (and between warm Vercel invocations).
import { MongoClient } from "mongodb";

let ready;

export function db() {
  if (!process.env.MONGODB_URI) return Promise.reject(new Error("MONGODB_URI is not set"));
  ready ??= MongoClient.connect(process.env.MONGODB_URI, { maxPoolSize: 5 })
    .then(async (client) => {
      const database = client.db(process.env.MONGODB_DB || "dialkeepers");
      const posts = database.collection("posts");
      await posts.createIndex({ slug: 1 }, { unique: true });
      await posts.createIndex({ status: 1, publishedAt: -1 });
      return database;
    })
    .catch((err) => {
      ready = undefined; // try again on the next request
      throw err;
    });
  return ready;
}
