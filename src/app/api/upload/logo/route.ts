import https from "node:https";
import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { requireStaffMember } from "@/lib/staff-auth";

const CLOUDINARY_CLOUD_NAME = "oio2efzd";
const CLOUDINARY_UPLOAD_PRESET = "cafe saas";
const CLOUDINARY_PATH = `/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`;

function uploadBufferToCloudinaryIPv4(params: {
  fileBytes: Buffer;
  fileName: string;
  mimeType: string;
}): Promise<{ status: number; body: string }> {
  const boundary = `----CafeSaasBoundary${Date.now().toString(36)}${Math.random()
    .toString(36)
    .slice(2, 8)}`;

  const presetPart = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="upload_preset"\r\n\r\n${CLOUDINARY_UPLOAD_PRESET}\r\n`,
    "utf8"
  );
  const fileHeader = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${params.fileName.replace(
      /"/g,
      ""
    )}"\r\nContent-Type: ${params.mimeType || "image/webp"}\r\n\r\n`,
    "utf8"
  );
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`, "utf8");
  const payload = Buffer.concat([presetPart, fileHeader, params.fileBytes, footer]);

  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: "api.cloudinary.com",
        port: 443,
        path: CLOUDINARY_PATH,
        method: "POST",
        family: 4,
        timeout: 20000,
        headers: {
          "Content-Type": `multipart/form-data; boundary=${boundary}`,
          "Content-Length": payload.length,
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          resolve({
            status: res.statusCode ?? 500,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
      }
    );

    req.on("timeout", () => {
      req.destroy(new Error("Cloudinary upload timed out after 20s"));
    });
    req.on("error", (err) => reject(err));
    req.write(payload);
    req.end();
  });
}

export async function POST(request: Request) {
  try {
    const { caller, db } = await withVerifiedAuth(request);
    await requireStaffMember(db, caller, ["owner"]);

    const incoming = await request.formData();
    const file = incoming.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Image file is required" }, { status: 400 });
    }
    if (!file.type.startsWith("image/")) {
      return NextResponse.json(
        { error: "Only image files (PNG, JPG, WebP) are allowed" },
        { status: 400 }
      );
    }
    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json(
        { error: "Cropped logo must be under 5 MB" },
        { status: 400 }
      );
    }

    const arrayBuf = await file.arrayBuffer();
    const { status, body } = await uploadBufferToCloudinaryIPv4({
      fileBytes: Buffer.from(arrayBuf),
      fileName: file.name || `cafe-logo-${Date.now()}.webp`,
      mimeType: file.type,
    });

    const json = JSON.parse(body || "{}") as {
      secure_url?: string;
      error?: { message?: string };
    };

    if (status < 200 || status >= 300 || !json.secure_url) {
      return NextResponse.json(
        {
          error:
            json.error?.message ||
            `Cloudinary upload failed (${status})`,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({ secure_url: json.secure_url });
  } catch (err) {
    return apiError(err);
  }
}
