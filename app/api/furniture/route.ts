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

    const { data, error: dbErr } = await supabaseAdmin
      .from("furniture")
      .insert([
        {
          name,
          category,
          width_meters: widthMeters,
          length_meters: lengthMeters,
          height_meters: heightMeters,
          thumbnail_url: thumbUrlData.publicUrl,
          model_url: modelUrlData.publicUrl,
        },
      ])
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
    const body = await req.json();
    const { id, ...updates } = body;
    if (!id) {
      return NextResponse.json({ error: "Missing furniture id" }, { status: 400 });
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
