/**
 * לקוח GraphQL דק ל-API של מונדיי, לשימוש חד-פעמי במיגרציה.
 * דורש משתנה סביבה MONDAY_API_TOKEN (טוקן אישי מהחשבון של עדי/מורן
 * במונדיי: Avatar → Admin → API).
 */

const MONDAY_API_URL = "https://api.monday.com/v2";

export interface MondayColumnValue {
  id: string;
  text: string | null;
  value: string | null;
  linked_item_ids?: string[];
}

export interface MondayItem {
  id: string;
  name: string;
  column_values: MondayColumnValue[];
  group: { id: string; title: string };
}

interface ItemsPageResponse {
  boards: Array<{
    items_page: {
      cursor: string | null;
      items: MondayItem[];
    };
  }>;
}

function getApiToken(): string {
  const token = process.env.MONDAY_API_TOKEN;
  if (!token) {
    throw new Error(
      "MONDAY_API_TOKEN חסר. הגדירו אותו בסביבה לפני הרצת המיגרציה (טוקן אישי מתוך מונדיי: Avatar → Admin → API)."
    );
  }
  return token;
}

async function mondayRequest<T>(
  query: string,
  variables: Record<string, unknown>
): Promise<T> {
  const res = await fetch(MONDAY_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: getApiToken(),
      "API-Version": "2024-10",
    },
    body: JSON.stringify({ query, variables }),
  });
  const json = (await res.json()) as { data?: T; errors?: unknown[] };
  if (!res.ok || json.errors) {
    throw new Error(
      `Monday API error: ${res.status} ${JSON.stringify(json.errors ?? json)}`
    );
  }
  return json.data as T;
}

// column_values.value חוזר ריק עבור עמודות board_relation ב-API 2024-10;
// צריך את ה-fragment הטיפוסי כדי לקבל את ה-IDs של הפריטים המקושרים.
const COLUMN_VALUES_FRAGMENT = `
  id
  text
  value
  ... on BoardRelationValue {
    linked_item_ids
  }
`;

const ITEMS_PAGE_QUERY = `
  query ($boardId: [ID!], $cursor: String, $limit: Int!) {
    boards(ids: $boardId) {
      items_page(limit: $limit, cursor: $cursor) {
        cursor
        items {
          id
          name
          group { id title }
          column_values { ${COLUMN_VALUES_FRAGMENT} }
        }
      }
    }
  }
`;

const ITEMS_PAGE_NEXT_QUERY = `
  query ($cursor: String!, $limit: Int!) {
    next_items_page(limit: $limit, cursor: $cursor) {
      cursor
      items {
        id
        name
        group { id title }
        column_values { ${COLUMN_VALUES_FRAGMENT} }
      }
    }
  }
`;

/** שולף את כל הפריטים של לוח, עם pagination מלא (עד 500 לעמוד). */
export async function fetchAllBoardItems(
  boardId: number,
  pageSize = 500
): Promise<MondayItem[]> {
  const items: MondayItem[] = [];

  const first = await mondayRequest<ItemsPageResponse>(ITEMS_PAGE_QUERY, {
    boardId: [String(boardId)],
    cursor: null,
    limit: pageSize,
  });
  const page = first.boards[0]?.items_page;
  if (!page) return items;
  items.push(...page.items);
  let cursor = page.cursor;

  while (cursor) {
    const next = await mondayRequest<{
      next_items_page: { cursor: string | null; items: MondayItem[] };
    }>(ITEMS_PAGE_NEXT_QUERY, { cursor, limit: pageSize });
    items.push(...next.next_items_page.items);
    cursor = next.next_items_page.cursor;
  }

  return items;
}

/** עוזר: מוצא ערך עמודה לפי column id, או null אם לא קיים/ריק. */
export function colText(item: MondayItem, columnId: string): string | null {
  const col = item.column_values.find((c) => c.id === columnId);
  const text = col?.text?.trim();
  return text ? text : null;
}

export function colRawValue(
  item: MondayItem,
  columnId: string
): unknown | null {
  const col = item.column_values.find((c) => c.id === columnId);
  if (!col?.value) return null;
  try {
    return JSON.parse(col.value);
  } catch {
    return null;
  }
}

/** מחלץ מזהי פריטים מקושרים מעמודת board_relation. */
export function colLinkedItemIds(item: MondayItem, columnId: string): string[] {
  const col = item.column_values.find((c) => c.id === columnId);
  if (col?.linked_item_ids?.length) return col.linked_item_ids.map(String);
  // גיבוי לתאימות עם גרסאות API ישנות יותר, שבהן value מכיל linkedPulseIds.
  const raw = colRawValue(item, columnId) as { linkedPulseIds?: Array<{ linkedPulseId: number }> } | null;
  return raw?.linkedPulseIds?.map((l) => String(l.linkedPulseId)) ?? [];
}
