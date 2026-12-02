
"use strict";

const redis = require("redis");
const config = require("./config");

const client = redis.createClient(
  config.redisUrl
    ? { url: config.redisUrl }
    : {
        socket: {
          host: config.redisHost,
          port: config.redisPort
        }
      }
);

client.on("error", (err) => {
  console.error("Redis Client Error:", err.message);
});

client.on("ready", () => {
  console.log("Redis connection ready");
});

const connection = client.connect();

module.exports = class Cache {
  static async insert(key) {
    await connection;
    await client.set(key, "", { EX: 15 });
  }

  static async remove(key) {
    await connection;
    const response = await client.del(key);
    return response > 0;
  }
};
