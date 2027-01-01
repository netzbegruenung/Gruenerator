-- Eigenes Profilbild, getrennt vom Friend (`avatar_robot_id`).
-- NULL heißt: das Profilbild ist der Friend. Sonst der Dateiname unter
-- uploads/profile-avatars (services/user/profileAvatarImage.ts).
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS avatar_image TEXT;
