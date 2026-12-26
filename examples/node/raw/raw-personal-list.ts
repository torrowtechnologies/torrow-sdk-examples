/**
 * Низкоуровневый REST через `client.raw.get` (путь OpenAPI + query; тип ответа выводится из схемы).
 * Тот же эндпоинт удобнее через `client.contacts.list` — см. **`contacts-list-personal.ts`**.
 *
 * Эндпоинт требует вошедшего пользователя. **Сессия:** см. **`examples/node/_shared/README.md`**.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Сессия примера: восстановление токенов из файла или OTP; access-токен клиент подставляет сам.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/raw-personal-list",
  });

  // GET личного списка контактов через raw: query проверяется по OpenAPI, ответ — массив ContactItem схемы.
  const list = await client.raw.get("/api/v1/contacts/personallist", {
    query: { take: 5, skip: 0 },
  });

  // Проверяем форму ответа: raw не проецирует ответ, но страница не должна превышать take.
  if (!Array.isArray(list) || list.length > 5) {
    throw new Error(`raw.get personallist: ожидался массив до 5 элементов, got ${JSON.stringify(list)}`);
  }

  // Краткий итог: сколько элементов и префиксы id (не полный dump)
  console.log(
    JSON.stringify({
      count: list.length,
      sampleIds: list.map((c) => (c.id ? `${c.id.slice(0, 8)}…` : "?")),
    }),
  );
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
