const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

const dbPath = process.env.DB_PATH
    ? path.resolve(process.env.DB_PATH)
    : path.join(__dirname, '../data/league.db');
const uploadDir = process.env.UPLOADS_PATH
    ? path.resolve(process.env.UPLOADS_PATH)
    : path.join(__dirname, 'uploads');

fs.mkdirSync(path.dirname(dbPath), { recursive: true });
fs.mkdirSync(uploadDir, { recursive: true });

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const storageBucket = process.env.SUPABASE_STORAGE_BUCKET || 'league-images';
const supabase = supabaseUrl && supabaseKey
    ? createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } })
    : null;
let storageBucketReady;

function safeFilename(originalName) {
    return (originalName || 'upload')
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .replace(/^\.+/, '')
        .slice(0, 180);
}

async function ensureStorageBucket() {
    if (!supabase) return;
    if (!storageBucketReady) {
        storageBucketReady = (async () => {
            const { data: buckets, error: listError } = await supabase.storage.listBuckets();
            if (listError) throw new Error(`Unable to check Supabase storage buckets: ${listError.message}`);
            if (buckets.some(bucket => bucket.name === storageBucket)) return;

            const { error: createError } = await supabase.storage.createBucket(storageBucket, {
                public: true,
                fileSizeLimit: 5 * 1024 * 1024,
                allowedMimeTypes: ['image/*']
            });
            if (!createError) return;

            const { data: currentBuckets, error: retryError } = await supabase.storage.listBuckets();
            if (retryError || !currentBuckets.some(bucket => bucket.name === storageBucket)) {
                throw new Error(`Unable to create Supabase storage bucket "${storageBucket}": ${createError.message}`);
            }
        })().catch(error => {
            storageBucketReady = null;
            throw error;
        });
    }
    await storageBucketReady;
}

async function saveUploadedFile(file, folder) {
    if (!file) return null;

    if (supabase) {
        await ensureStorageBucket();
        const filename = `${Date.now()}-${safeFilename(file.originalname)}`;
        const objectPath = `${folder}/${filename}`;
        const { error } = await supabase.storage
            .from(storageBucket)
            .upload(objectPath, file.buffer, { contentType: file.mimetype, upsert: false });
        if (error) throw new Error(`Supabase upload failed: ${error.message}`);
        const { data } = supabase.storage.from(storageBucket).getPublicUrl(objectPath);
        return data.publicUrl;
    }

    if (file.filename) return '/uploads/' + file.filename;
    const filename = `${Date.now()}-${safeFilename(file.originalname)}`;
    fs.writeFileSync(path.join(uploadDir, filename), file.buffer);
    return '/uploads/' + filename;
}

async function deleteUploadedFile(imageUrl) {
    if (!imageUrl) return;
    if (!supabase) {
        if (!imageUrl.startsWith('/uploads/')) return;
        const filename = path.basename(imageUrl);
        const localPath = path.join(uploadDir, filename);
        await fs.promises.rm(localPath, { force: true });
        return;
    }
    const marker = `/storage/v1/object/public/${storageBucket}/`;
    const markerIndex = imageUrl.indexOf(marker);
    if (markerIndex === -1) return;
    const objectPath = imageUrl.slice(markerIndex + marker.length);
    await supabase.storage.from(storageBucket).remove([objectPath]);
}

module.exports = {
    dbPath,
    uploadDir,
    supabase,
    storageBucket,
    saveUploadedFile,
    deleteUploadedFile
};
