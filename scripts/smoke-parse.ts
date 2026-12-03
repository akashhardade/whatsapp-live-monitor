import { parseWebhook } from "../src/parseWebhook.js";

const sample = {
  object: "whatsapp_business_account",
  entry: [
    {
      id: "WABA",
      changes: [
        {
          field: "messages",
          value: {
            messaging_product: "whatsapp",
            metadata: {
              display_phone_number: "15550783881",
              phone_number_id: "106540352242922",
            },
            contacts: [
              { profile: { name: "Sheena Nelson" }, wa_id: "16505551234" },
            ],
            messages: [
              {
                from: "16505551234",
                id: "wamid.TEST",
                timestamp: "1749416383",
                type: "text",
                text: { body: "Does it come in another color?" },
              },
            ],
          },
        },
      ],
    },
  ],
};

const rows = parseWebhook(sample);
if (rows.length !== 1 || rows[0].body !== "Does it come in another color?") {
  console.error("parse failed", rows);
  process.exit(1);
}
console.log("smoke-parse ok", rows[0].waId, rows[0].body);
