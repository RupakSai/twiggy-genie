CREATE TABLE "SavedAddress" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "label" TEXT NOT NULL,
    "house" TEXT NOT NULL,
    "street" TEXT NOT NULL,
    "locality" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "postalCode" TEXT NOT NULL,
    "landmark" TEXT NOT NULL,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "pinSource" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SavedAddress_coordinate_pair" CHECK (("lat" IS NULL) = ("lng" IS NULL))
);
CREATE INDEX "SavedAddress_userId_createdAt_idx" ON "SavedAddress"("userId", "createdAt");
CREATE UNIQUE INDEX "SavedAddress_one_default" ON "SavedAddress"("userId") WHERE "isDefault";
ALTER TABLE "User" ADD COLUMN "activeAddressId" TEXT REFERENCES "SavedAddress"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE UNIQUE INDEX "User_activeAddressId_key" ON "User"("activeAddressId");

INSERT INTO "SavedAddress" ("id", "userId", "label", "house", "street", "locality", "city", "state", "postalCode", "landmark", "lat", "lng", "pinSource", "isDefault")
SELECT "id", "id", 'Saved address', '', "address", '', "city",
    CASE "city" WHEN 'Hyderabad' THEN 'Telangana' WHEN 'Bengaluru' THEN 'Karnataka'
        WHEN 'Chennai' THEN 'Tamil Nadu' WHEN 'Delhi' THEN 'Delhi' ELSE 'Maharashtra' END,
    '', '', CASE WHEN "lng" IS NOT NULL THEN "lat" END, CASE WHEN "lat" IS NOT NULL THEN "lng" END,
    CASE WHEN "lat" IS NOT NULL AND "lng" IS NOT NULL THEN 'legacy' ELSE 'approximate' END, true
FROM "User" WHERE length(trim("address")) >= 3;

UPDATE "User" SET "activeAddressId" = "id" WHERE EXISTS (SELECT 1 FROM "SavedAddress" WHERE "SavedAddress"."id" = "User"."id");
