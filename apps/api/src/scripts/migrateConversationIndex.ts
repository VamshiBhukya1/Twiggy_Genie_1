import "../config.js";
import { connectDatabase, ConversationModel, disconnectDatabase } from "@twiggy/database";

async function migrateConversationIndex(): Promise<void> {
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) throw new Error("MONGODB_URI is required to migrate the conversation index.");
  await connectDatabase(mongoUri);
  try {
    const indexes = await ConversationModel.collection.indexes();
    for (const index of indexes) {
      const isUserIdIndex =
        index.unique === true &&
        index.key !== undefined &&
        Object.keys(index.key).length === 1 &&
        index.key.userId === 1;
      if (isUserIdIndex && index.name) {
        await ConversationModel.collection.dropIndex(index.name);
      }
    }
    await ConversationModel.collection.createIndex({ userId: 1 });
  } finally {
    await disconnectDatabase();
  }
}

await migrateConversationIndex();
