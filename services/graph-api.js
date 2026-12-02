
"use strict";

const config = require("./config");

const {
  buildLimitedTimeOfferTemplatePayload,
  buildMediaCardCarouselPayload,
  buildUtilityTemplatePayload,
} = require("./message-payloads");

// Set GRAPH_API_VERSION in Render environment variables.
// This default matches the version seen in your earlier SDK logs.
const GRAPH_API_VERSION = process.env.GRAPH_API_VERSION || "v27.0";

module.exports = class GraphApi {
  static async #postMessage(senderPhoneNumberId, body) {
    const url =
      `https://graph.facebook.com/${GRAPH_API_VERSION}/` +
      `${senderPhoneNumberId}/messages`;

    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      console.error("WhatsApp Graph API error:", {
        httpStatus: response.status,
        error: data.error || data,
      });

      throw new Error(
        data.error?.message ||
        `WhatsApp API request failed with status ${response.status}`
      );
    }

    return data;
  }

  static async #makeApiCall(messageId, senderPhoneNumberId, requestBody) {
    if (!config.accessToken) {
      throw new Error("ACCESS_TOKEN is missing");
    }

    if (!senderPhoneNumberId) {
      throw new Error("WhatsApp Phone Number ID is missing");
    }

    // Mark the incoming message as read.
    if (messageId) {
      await this.#postMessage(senderPhoneNumberId, {
        messaging_product: "whatsapp",
        status: "read",
        message_id: messageId,
      });
    }

    // Send the actual WhatsApp message.
    const response = await this.#postMessage(
      senderPhoneNumberId,
      requestBody
    );

    console.log("WhatsApp message sent successfully:", {
      phoneNumberId: senderPhoneNumberId,
      messageId: response.messages?.[0]?.id,
    });

    return response;
  }

  static async messageWithInteractiveReply(
    messageId,
    senderPhoneNumberId,
    recipientPhoneNumber,
    messageText,
    replyCTAs
  ) {
    const requestBody = {
      messaging_product: "whatsapp",
      to: recipientPhoneNumber,
      type: "interactive",
      interactive: {
        type: "button",
        body: {
          text: messageText,
        },
        action: {
          buttons: replyCTAs.map((cta) => ({
            type: "reply",
            reply: {
              id: cta.id,
              title: cta.title,
            },
          })),
        },
      },
    };

    return this.#makeApiCall(
      messageId,
      senderPhoneNumberId,
      requestBody
    );
  }

  static async messageWithUtilityTemplate(
    messageId,
    senderPhoneNumberId,
    recipientPhoneNumber,
    options
  ) {
    const requestBody = buildUtilityTemplatePayload({
      recipientPhoneNumber,
      ...options,
    });

    return this.#makeApiCall(
      messageId,
      senderPhoneNumberId,
      requestBody
    );
  }

  static async messageWithLimitedTimeOfferTemplate(
    messageId,
    senderPhoneNumberId,
    recipientPhoneNumber,
    options
  ) {
    const expirationTimeMs = Date.now() + 48 * 60 * 60 * 1000;

    const requestBody = buildLimitedTimeOfferTemplatePayload({
      recipientPhoneNumber,
      expirationTimeMs,
      ...options,
    });

    return this.#makeApiCall(
      messageId,
      senderPhoneNumberId,
      requestBody
    );
  }

  static async messageWithMediaCardCarousel(
    messageId,
    senderPhoneNumberId,
    recipientPhoneNumber,
    options
  ) {
    const requestBody = buildMediaCardCarouselPayload({
      recipientPhoneNumber,
      ...options,
    });

    return this.#makeApiCall(
      messageId,
      senderPhoneNumberId,
      requestBody
    );
  }
};
