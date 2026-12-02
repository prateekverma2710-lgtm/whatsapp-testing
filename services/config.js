/**
 * Copyright 2021-present, Facebook, Inc. All rights reserved.
 *
 * This source code is licensed under the BSD-style license found in the
 * LICENSE file in the root directory of this source tree.
 */


"use strict";

require("dotenv").config();

const ENV_VARS = [
  "ACCESS_TOKEN",
  "APP_SECRET",
  "VERIFY_TOKEN"
];

const MEDIA_ID_ENV_VARS = [
  "GROCERIES_MEDIA_ID",
  "STRAWBERRIES_MEDIA_ID",
  "SHEET_PAN_DINNER_MEDIA_ID",
  "SALAD_BOWL_MEDIA_ID"
];

const MEDIA_ID_PLACEHOLDER = "1234567890";

function getMediaId(key) {
  const value = process.env[key];
  return value && value.trim();
}

module.exports = Object.freeze({
  // Meta credentials
  appSecret: process.env.APP_SECRET,
  accessToken: process.env.ACCESS_TOKEN,
  verifyToken: process.env.VERIFY_TOKEN,
  phoneNumberId: process.env.PHONE_NUMBER_ID,

  // Media IDs
  groceriesMediaId: getMediaId("GROCERIES_MEDIA_ID"),
  strawberriesMediaId: getMediaId("STRAWBERRIES_MEDIA_ID"),
  sheetPanDinnerMediaId: getMediaId("SHEET_PAN_DINNER_MEDIA_ID"),
  saladBowlMediaId: getMediaId("SALAD_BOWL_MEDIA_ID"),

  // Server
  port: process.env.PORT || 8080,

  // Redis
  redisUrl: process.env.REDIS_URL || null,
  redisHost: process.env.REDIS_HOST || "127.0.0.1",
  redisPort: Number(process.env.REDIS_PORT || 6379),

  checkEnvVariables: function () {
    ENV_VARS.forEach((key) => {
      if (!process.env[key]) {
        console.warn("WARNING: Missing environment variable " + key);
      }
    });

    const invalidMediaIds = MEDIA_ID_ENV_VARS.filter((key) => {
      const value = getMediaId(key);

      return (
        !value ||
        value === MEDIA_ID_PLACEHOLDER ||
        value === "ADD_" + key + "_HERE"
      );
    });

    if (invalidMediaIds.length > 0) {
      throw new Error(
        "Missing or invalid media IDs: " +
        invalidMediaIds.join(", ")
      );
    }
  }
});
