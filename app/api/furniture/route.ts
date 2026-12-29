import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

const BUCKET = "rapi-studio";

async function ensureBucket() {
  const { data: buckets } = await supabaseAdmin.storage.listBuckets();
  const exists = buckets?.some((b) => b.name === BUCKET);
  if (!exists) {
    const { error } = await supabaseAdmin.storage.createBucket(BUCKET, {
      public: true,
    });
    if (error && !error.message?.toLowerCase().includes("already exists")) {
      throw error;
    }
  }
}

export async function GET() {
  try {
    const { data, error } = await supabaseAdmin
      .from("furniture")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ data });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to fetch furniture" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const name = String(formData.get("name") || "").trim();
    const category = String(formData.get("category") || "").trim();
    const widthMeters = Number(formData.get("widthMeters"));
    const lengthMeters = Number(formData.get("lengthMeters"));
    const heightMeters = Number(formData.get("heightMeters"));
    const thumbnail = formData.get("thumbnail") as File | null;
    const model = formData.get("model") as File | null;
    const elevationImage = formData.get("elevationImage") as File | null;

    if (!name || !category || !thumbnail || !model) {
      return NextResponse.json(
        { error: "Missing required fields (name, category, thumbnail, model)." },
        { status: 400 }
      );
    }

    await ensureBucket();

    const timestamp = Date.now();
    const safeName =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "furniture";

    const thumbPath = `forniture/thumbnail/${timestamp}-${safeName}.webp`;
    const thumbBuffer = Buffer.from(await thumbnail.arrayBuffer());
    const { error: thumbErr } = await supabaseAdmin.storage
      .from(BUCKET)
      .upload(thumbPath, thumbBuffer, {
        contentType: "image/webp",
        upsert: false,
      });
    if (thumbErr) {
      return NextResponse.json({ error: thumbErr.message }, { status: 500 });
    }

    const modelPath = `forniture/3D-model/${timestamp}-${safeName}.glb`;
    const modelBuffer = Buffer.from(await model.arrayBuffer());
    const { error: modelErr } = await supabaseAdmin.storage
      .from(BUCKET)
      .upload(modelPath, modelBuffer, {
        contentType: "model/gltf-binary",
        upsert: false,
      });
    if (modelErr) {
      return NextResponse.json({ error: modelErr.message }, { status: 500 });
    }

    const { data: thumbUrlData } = supabaseAdmin.storage
      .from(BUCKET)
      .getPublicUrl(thumbPath);
    const { data: modelUrlData } = supabaseAdmin.storage
      .from(BUCKET)
      .getPublicUrl(modelPath);

    let elevationUrl: string | null = null;
    if (elevationImage && elevationImage.size > 0) {
      const elevPath = `forniture/2D/${timestamp}-${safeName}.webp`;
      const elevBuffer = Buffer.from(await elevationImage.arrayBuffer());
      const { error: elevErr } = await supabaseAdmin.storage
        .from(BUCKET)
        .upload(elevPath, elevBuffer, {
          contentType: "image/webp",
          upsert: false,
        });
      if (elevErr) {
        return NextResponse.json({ error: elevErr.message }, { status: 500 });
      }
      elevationUrl = supabaseAdmin.storage
        .from(BUCKET)
        .getPublicUrl(elevPath).data.publicUrl;
    }

    const insertPayload: Record<string, any> = {
      name,
      category,
      width_meters: widthMeters,
      length_meters: lengthMeters,
      height_meters: heightMeters,
      thumbnail_url: thumbUrlData.publicUrl,
      model_url: modelUrlData.publicUrl,
    };
    if (elevationUrl) {
      insertPayload.elevation_url = elevationUrl;
    }

    const { data, error: dbErr } = await supabaseAdmin
      .from("furniture")
      .insert([insertPayload])
      .select()
      .single();

    if (dbErr) {
      return NextResponse.json({ error: dbErr.message }, { status: 500 });
    }

    return NextResponse.json({ data }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to create furniture" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const contentType = req.headers.get("content-type") || "";
    let id = "";
    const updates: Record<string, any> = {};

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      id = String(formData.get("id") || "").trim();
      if (!id) {
        return NextResponse.json({ error: "Missing furniture id" }, { status: 400 });
      }

      const name = formData.get("name");
      const category = formData.get("category");
      const widthMeters = formData.get("widthMeters");
      const lengthMeters = formData.get("lengthMeters");
      const heightMeters = formData.get("heightMeters");
      const thumbnail = formData.get("thumbnail") as File | null;
      const model = formData.get("model") as File | null;
      const elevationImage = formData.get("elevationImage") as File | null;

      if (name !== null && String(name).trim()) updates.name = String(name).trim();
      if (category !== null && String(category).trim()) updates.category = String(category).trim();
      if (widthMeters !== null && String(widthMeters).trim()) updates.width_meters = Number(widthMeters);
      if (lengthMeters !== null && String(lengthMeters).trim()) updates.length_meters = Number(lengthMeters);
      if (heightMeters !== null && String(heightMeters).trim()) updates.height_meters = Number(heightMeters);

      const needsUpload =
        (thumbnail && thumbnail.size > 0) ||
        (model && model.size > 0) ||
        (elevationImage && elevationImage.size > 0);

      if (needsUpload) {
        await ensureBucket();
        const timestamp = Date.now();
        const safeName =
          String(updates.name || "furniture")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "") || "furniture";

        if (thumbnail && thumbnail.size > 0) {
          const thumbPath = `forniture/thumbnail/${timestamp}-${safeName}.webp`;
          const thumbBuffer = Buffer.from(await thumbnail.arrayBuffer());
          const { error: thumbErr } = await supabaseAdmin.storage
            .from(BUCKET)
            .upload(thumbPath, thumbBuffer, {
              contentType: "image/webp",
              upsert: false,
            });
          if (thumbErr) {
            return NextResponse.json({ error: thumbErr.message }, { status: 500 });
          }
          updates.thumbnail_url = supabaseAdmin.storage
            .from(BUCKET)
            .getPublicUrl(thumbPath).data.publicUrl;
        }

        if (model && model.size > 0) {
          const modelPath = `forniture/3D-model/${timestamp}-${safeName}.glb`;
          const modelBuffer = Buffer.from(await model.arrayBuffer());
          const { error: modelErr } = await supabaseAdmin.storage
            .from(BUCKET)
            .upload(modelPath, modelBuffer, {
              contentType: "model/gltf-binary",
              upsert: false,
            });
          if (modelErr) {
            return NextResponse.json({ error: modelErr.message }, { status: 500 });
          }
          updates.model_url = supabaseAdmin.storage
            .from(BUCKET)
            .getPublicUrl(modelPath).data.publicUrl;
        }

        if (elevationImage && elevationImage.size > 0) {
          const elevPath = `forniture/2D/${timestamp}-${safeName}.webp`;
          const elevBuffer = Buffer.from(await elevationImage.arrayBuffer());
          const { error: elevErr } = await supabaseAdmin.storage
            .from(BUCKET)
            .upload(elevPath, elevBuffer, {
              contentType: "image/webp",
              upsert: false,
            });
          if (elevErr) {
            return NextResponse.json({ error: elevErr.message }, { status: 500 });
          }
          updates.elevation_url = supabaseAdmin.storage
            .from(BUCKET)
            .getPublicUrl(elevPath).data.publicUrl;
        }
      }
    } else {
      const body = await req.json();
      id = body.id;
      Object.assign(updates, body);
      delete updates.id;
      if (!id) {
        return NextResponse.json({ error: "Missing furniture id" }, { status: 400 });
      }
    }

    const { data, error } = await supabaseAdmin
      .from("furniture")
      .update(updates)
      .eq("id", id)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ data });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to update furniture" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Missing furniture id" }, { status: 400 });
    }

    const { error } = await supabaseAdmin.from("furniture").delete().eq("id", id);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to delete furniture" },
      { status: 500 }
    );
  }
}
