ALTER TABLE "User" ADD COLUMN "vegMode" TEXT NOT NULL DEFAULT 'off';
ALTER TABLE "User" ADD CONSTRAINT "User_vegMode_check" CHECK ("vegMode" IN ('off', 'dishes', 'restaurants'));
