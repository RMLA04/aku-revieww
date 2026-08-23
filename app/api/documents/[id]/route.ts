import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { artifacts } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return new NextResponse("Not authenticated.", { status: 401 });
  }

  const { id } = await params;
  const [doc] = await db.select().from(artifacts).where(eq(artifacts.id, id)).limit(1);

  if (!doc || !doc.fileContentBase64) {
    return new NextResponse("Document not found.", { status: 404 });
  }

  const buffer = Buffer.from(doc.fileContentBase64, "base64");

  return new NextResponse(buffer, {
    headers: {
      "Content-Type": doc.fileMimeType ?? "application/octet-stream",
      "Content-Disposition": `attachment; filename="${doc.fileName ?? "document"}"`,
      "Content-Length": String(buffer.length),
    },
  });
}
