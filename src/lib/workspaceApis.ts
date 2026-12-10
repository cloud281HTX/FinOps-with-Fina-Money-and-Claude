const DRIVE_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const SHEETS_BASE = 'https://sheets.googleapis.com/v4';
const PEOPLE_BASE = 'https://people.googleapis.com/v1';

export class WorkspaceApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function workspaceFetch<T>(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.headers || {}),
    },
  });

  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new WorkspaceApiError(
      res.status,
      `Google Workspace API error (${res.status}): ${text.slice(0, 260)}`
    );
  }

  if (res.status === 204) {
    return {} as T;
  }
  return (await res.json()) as T;
}

// --- Google Drive API ---

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
}

export async function listDriveFiles(
  accessToken: string,
  opts: { q?: string; pageSize?: number } = {}
): Promise<DriveFileItem[]> {
  const params = new URLSearchParams({
    pageSize: String(opts.pageSize ?? 25),
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,mimeType,modifiedTime,size,webViewLink)',
    q: opts.q || 'trashed = false',
  });
  const res = await workspaceFetch<{ files?: DriveFileItem[] }>(
    `${DRIVE_BASE}/files?${params.toString()}`,
    accessToken
  );
  return res.files || [];
}

export async function uploadBlobToDrive(
  accessToken: string,
  params: {
    name: string;
    mimeType: string;
    blob: Blob;
  }
): Promise<DriveFileItem> {
  const boundary = `finops_drive_${Date.now()}`;
  const metadataPart = JSON.stringify({
    name: params.name,
    mimeType: params.mimeType,
  });

  const fileBytes = await params.blob.arrayBuffer();
  const encoder = new TextEncoder();
  const preamble = encoder.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadataPart}\r\n--${boundary}\r\nContent-Type: ${params.mimeType}\r\n\r\n`
  );
  const epilogue = encoder.encode(`\r\n--${boundary}--`);
  const multipartBody = new Uint8Array(
    preamble.length + fileBytes.byteLength + epilogue.length
  );
  multipartBody.set(preamble, 0);
  multipartBody.set(new Uint8Array(fileBytes), preamble.length);
  multipartBody.set(epilogue, preamble.length + fileBytes.byteLength);

  return workspaceFetch<DriveFileItem>(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink`,
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );
}

export async function trashDriveFile(
  accessToken: string,
  fileId: string
): Promise<void> {
  await workspaceFetch<DriveFileItem>(
    `${DRIVE_BASE}/files/${encodeURIComponent(fileId)}`,
    accessToken,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    }
  );
}

// --- Google Sheets API ---

export interface SheetMetadata {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl?: string;
  sheets: Array<{
    sheetId: number;
    title: string;
    rowCount?: number;
    columnCount?: number;
  }>;
}

export async function getSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SheetMetadata> {
  const raw = await workspaceFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  }>(
    `${SHEETS_BASE}/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties`,
    accessToken
  );

  return {
    spreadsheetId: raw.spreadsheetId,
    title: raw.properties?.title || 'Untitled Spreadsheet',
    spreadsheetUrl: raw.spreadsheetUrl,
    sheets: (raw.sheets || []).map((s, idx) => ({
      sheetId: s.properties?.sheetId ?? idx,
      title: s.properties?.title || `Tab ${idx + 1}`,
      rowCount: s.properties?.gridProperties?.rowCount,
      columnCount: s.properties?.gridProperties?.columnCount,
    })),
  };
}

export async function readSpreadsheetRange(
  accessToken: string,
  spreadsheetId: string,
  range: string
): Promise<string[][]> {
  const raw = await workspaceFetch<{ values?: string[][] }>(
    `${SHEETS_BASE}/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}`,
    accessToken
  );
  return raw.values || [];
}

export async function createSpreadsheetWithRows(
  accessToken: string,
  params: {
    title: string;
    sheetTitle: string;
    rows: (string | number)[][];
  }
): Promise<{ spreadsheetId: string; spreadsheetUrl: string }> {
  const created = await workspaceFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
  }>(`${SHEETS_BASE}/spreadsheets`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      properties: { title: params.title },
      sheets: [{ properties: { title: params.sheetTitle } }],
    }),
  });

  if (params.rows.length > 0) {
    const safeTab = `'${params.sheetTitle.replace(/'/g, "''")}'!A1`;
    await workspaceFetch(
      `${SHEETS_BASE}/spreadsheets/${encodeURIComponent(created.spreadsheetId)}/values/${encodeURIComponent(safeTab)}:append?valueInputOption=USER_ENTERED`,
      accessToken,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ values: params.rows }),
      }
    );
  }

  return created;
}

export async function appendRowsToSpreadsheet(
  accessToken: string,
  params: {
    spreadsheetId: string;
    sheetTitle: string;
    rows: (string | number)[][];
  }
): Promise<{ updatedRows: number }> {
  const safeTab = `'${params.sheetTitle.replace(/'/g, "''")}'!A1`;
  const res = await workspaceFetch<{ updates?: { updatedRows?: number } }>(
    `${SHEETS_BASE}/spreadsheets/${encodeURIComponent(params.spreadsheetId)}/values/${encodeURIComponent(safeTab)}:append?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values: params.rows }),
    }
  );
  return { updatedRows: res.updates?.updatedRows ?? params.rows.length };
}

// --- Google Contacts (People API) ---

export interface GoogleContactItem {
  resourceName: string;
  displayName: string;
  email: string;
  phone: string;
  organization: string;
  title: string;
}

interface PeoplePerson {
  resourceName: string;
  names?: Array<{ displayName?: string }>;
  emailAddresses?: Array<{ value?: string }>;
  phoneNumbers?: Array<{ value?: string }>;
  organizations?: Array<{ name?: string; title?: string }>;
}

function normalizePerson(p: PeoplePerson): GoogleContactItem {
  return {
    resourceName: p.resourceName,
    displayName: p.names?.[0]?.displayName || 'Unnamed Contact',
    email: p.emailAddresses?.[0]?.value || '',
    phone: p.phoneNumbers?.[0]?.value || '',
    organization: p.organizations?.[0]?.name || '',
    title: p.organizations?.[0]?.title || '',
  };
}

export async function listGoogleContacts(
  accessToken: string,
  pageSize = 30
): Promise<GoogleContactItem[]> {
  const params = new URLSearchParams({
    personFields: 'names,emailAddresses,phoneNumbers,organizations',
    pageSize: String(pageSize),
    sortOrder: 'FIRST_NAME_ASCENDING',
  });
  const res = await workspaceFetch<{ connections?: PeoplePerson[] }>(
    `${PEOPLE_BASE}/people/me/connections?${params.toString()}`,
    accessToken
  );
  return (res.connections || []).map(normalizePerson);
}

export async function searchGoogleContacts(
  accessToken: string,
  query: string
): Promise<GoogleContactItem[]> {
  const params = new URLSearchParams({
    query,
    readMask: 'names,emailAddresses,phoneNumbers,organizations',
    pageSize: '20',
  });
  const res = await workspaceFetch<{ results?: Array<{ person: PeoplePerson }> }>(
    `${PEOPLE_BASE}/people:searchContacts?${params.toString()}`,
    accessToken
  );
  return (res.results || []).map((r) => normalizePerson(r.person));
}

export async function createGoogleContact(
  accessToken: string,
  params: {
    givenName: string;
    familyName?: string;
    email: string;
    organization?: string;
    title?: string;
  }
): Promise<GoogleContactItem> {
  const person = await workspaceFetch<PeoplePerson>(
    `${PEOPLE_BASE}/people:createContact`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        names: [
          {
            givenName: params.givenName,
            familyName: params.familyName || '',
          },
        ],
        emailAddresses: params.email ? [{ value: params.email }] : [],
        organizations:
          params.organization || params.title
            ? [{ name: params.organization || '', title: params.title || '' }]
            : [],
      }),
    }
  );
  return normalizePerson(person);
}
