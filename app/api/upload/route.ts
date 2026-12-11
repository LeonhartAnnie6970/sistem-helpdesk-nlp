import { put } from "@vercel/blob"
import { type NextRequest, NextResponse } from "next/server"
import jwt from "jsonwebtoken"
import fs from "fs/promises"
import path from "path"
import { getUploadDriver } from "@/lib/upload-driver"

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData()
    const file = formData.get("file") as File
    const type = formData.get("type") as string

    if (!file) {
      return NextResponse.json({ error: "File tidak ditemukan" }, { status: 400 })
    }

    const token = req.headers.get("authorization")?.replace("Bearer ", "")
    if (!token) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const jwtSecret = process.env.JWT_SECRET
    if (!jwtSecret) {
      return NextResponse.json({ error: "Server configuration error" }, { status: 500 })
    }

    let decoded: any
    try {
      decoded = jwt.verify(token, jwtSecret)
    } catch {
      return NextResponse.json({ error: "Invalid token" }, { status: 401 })
    }

    if (!type || !["user_report", "admin_resolution"].includes(type)) {
      return NextResponse.json({ error: "Invalid upload type" }, { status: 400 })
    }

    const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"]
if (!file.type || !allowedTypes.includes(file.type)) {
  return NextResponse.json({ error: "Format gambar harus JPG, PNG, WEBP, atau GIF" }, { status: 400 })
}

    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json({ error: "Ukuran file maksimum 5MB" }, { status: 400 })
    }

    const timestamp = Date.now()
    const originalFilename = file.name || "image"
    const safeFilename = path.basename(originalFilename).replace(/[^a-zA-Z0-9._-]/g, "_")
    const blobFilename = `${type}_${decoded.userId}_${timestamp}_${safeFilename}`

    const uploadDriver = getUploadDriver()

if (uploadDriver === "local") {

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

//     const folderMap: Record<string, string> = {
//     user_report: "user_reports",
//     admin_resolution: "admin_resolution",
// };

// const uploadDir = path.join(
//     process.cwd(),
//     "public",
//     "uploads",
//     folderMap[type]
// );

    const uploadDir = path.join(
    process.cwd(),
    "public",
    "uploads"
);

    await fs.mkdir(uploadDir, {
        recursive: true,
    });

    const filePath = path.join(uploadDir, blobFilename);

    await fs.writeFile(filePath, buffer);

    return NextResponse.json({
        success: true,
        url: `/uploads/${blobFilename}`,
        filename: originalFilename,
    });

}

    const blob = await put(blobFilename, file, {
      access: "public",
      token: process.env.BLOB_PROFILE_READ_WRITE_TOKEN,
    })

    return NextResponse.json({
      success: true,
      url: blob.url,
      filename: originalFilename,
    })

  } catch (error: any) {
    console.error("Upload error:", error?.message ?? error)
    return NextResponse.json({ error: "Upload gagal" }, { status: 500 })
  }
}
