import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import supabase from "@/lib/supabase";
import { getRequestUser } from "@/lib/getRequestUser";

/**
 * @auth user
 * Whether the signed-in account has a password to change, and whether it is a
 * Google or Apple account. With no password, the web settings card offers to set
 * one (POST /api/auth/set-password) and only names Google or Apple when one of
 * those flags is set: importer-created and invited accounts have neither.
 */
export async function GET(req) {
  try {
    const user = await getRequestUser(req);
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data, error } = await supabase
      .from("users")
      .select("password_hash, google_account, apple_account")
      .eq("id", user.id)
      .single();

    if (error || !data) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json({
      hasPassword: !!data.password_hash,
      oauth: !!(data.google_account || data.apple_account),
    });
  } catch (err) {
    console.error("Change password status error:", err);
    return NextResponse.json({ error: "Failed to load password status" }, { status: 500 });
  }
}

/**
 * @auth user
 * Change the signed-in account's password. Used by the web account settings
 * card and the mobile app's Change password screen.
 */
export async function POST(req) {
  try {
    const user = await getRequestUser(req);
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { currentPassword, newPassword } = await req.json();

    // Validation
    if (!currentPassword || !newPassword) {
      return NextResponse.json(
        { error: "Current password and new password are required" },
        { status: 400 }
      );
    }

    if (newPassword.length < 8) {
      return NextResponse.json(
        { error: "New password must be at least 8 characters" },
        { status: 400 }
      );
    }

    if (currentPassword === newPassword) {
      return NextResponse.json(
        { error: "New password must be different from current password" },
        { status: 400 }
      );
    }

    // Get user's current password hash
    const { data: userData, error: fetchError } = await supabase
      .from("users")
      .select("password_hash")
      .eq("id", user.id)
      .single();

    if (fetchError || !userData) {
      return NextResponse.json(
        { error: "User not found" },
        { status: 404 }
      );
    }

    // Check if user has a password (they might have signed up with Google)
    if (!userData.password_hash) {
      return NextResponse.json(
        { error: "Password change not available for OAuth accounts" },
        { status: 400 }
      );
    }

    // Verify current password
    const isValidPassword = await bcrypt.compare(
      currentPassword,
      userData.password_hash
    );

    if (!isValidPassword) {
      return NextResponse.json(
        { error: "Current password is incorrect" },
        { status: 400 }
      );
    }

    // Same cost as sign-up and the reset flow.
    const newPasswordHash = await bcrypt.hash(newPassword, 12);

    // Update password in database
    const { error: updateError } = await supabase
      .from("users")
      .update({ password_hash: newPasswordHash })
      .eq("id", user.id);

    if (updateError) {
      throw updateError;
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Change password error:", err);
    return NextResponse.json(
      { error: "Failed to change password" },
      { status: 500 }
    );
  }
}
