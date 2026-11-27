package com.untitled

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.graphics.Paint

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

import java.io.File
import java.io.FileOutputStream
import java.util.Locale
import java.nio.FloatBuffer

import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

class YoloModule(
    reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "YoloModule"

    private val inputSize = 640
    private val confidenceThreshold = 0.15f

    private data class Detection(
        val left: Float,
        val top: Float,
        val right: Float,
        val bottom: Float,
        val confidence: Float,
        val source: String
    ) {
        val width: Float get() = right - left
        val height: Float get() = bottom - top
        val area: Float get() = width * height
        val centerX: Float get() = (left + right) / 2f
        val centerY: Float get() = (top + bottom) / 2f
    }

    private data class Region(
        val left: Int,
        val top: Int,
        val right: Int,
        val bottom: Int,
        val name: String
    )

    @ReactMethod
    fun detectIngredients(
        imagePath: String,
        previewWidth: Double,
        previewHeight: Double,
        photoOrientation: String,
        promise: Promise
    ) {
        detectIngredientsInternal(
            imagePath, previewWidth, previewHeight, photoOrientation,
            fromGallery = false, promise = promise
        )
    }

    @ReactMethod
    fun detectGalleryIngredients(imageUri: String, promise: Promise) {
        try {
            val path = resolveGalleryImagePath(imageUri)
            detectIngredientsInternal(
                path, 1.0, 1.0, "auto",
                fromGallery = true, promise = promise
            )
        } catch (e: Exception) {
            promise.reject("GALLERY_IMAGE_ERROR", "Nie można otworzyć zdjęcia z galerii: ${e.message}", e)
        }
    }

    private fun resolveGalleryImagePath(uriString: String): String {
        require(uriString.isNotBlank()) { "Brak URI zdjęcia" }
        val uri = Uri.parse(uriString)
        return when (uri.scheme?.lowercase(Locale.ROOT)) {
            "content" -> {
                val output = File(
                    reactApplicationContext.cacheDir,
                    "inci_gallery_${System.nanoTime()}.img"
                )
                try {
                    val input = reactApplicationContext.contentResolver.openInputStream(uri)
                        ?: throw IllegalArgumentException("Nie można otworzyć content URI")
                    input.use { source ->
                        FileOutputStream(output).use { destination ->
                            source.copyTo(destination)
                        }
                    }
                    output.absolutePath
                } catch (e: Exception) {
                    output.delete()
                    throw e
                }
            }
            "file" -> uri.path ?: throw IllegalArgumentException("Niepoprawny file URI")
            null -> uriString // biblioteka może zwrócić zwykłą ścieżkę /data/...
            else -> throw IllegalArgumentException("Nieobsługiwany typ URI: ${uri.scheme}")
        }
    }

    private fun detectIngredientsInternal(
        imagePath: String,
        previewWidth: Double,
        previewHeight: Double,
        photoOrientation: String,
        fromGallery: Boolean,
        promise: Promise
    ) {
        var original: Bitmap? = null

        try {
            val cleanPath = imagePath.removePrefix("file://")


            val loaded = loadOrientedBitmap(cleanPath, photoOrientation)
            original = loaded.bitmap

            val imageWidth = original.width
            val imageHeight = original.height

            if (previewWidth <= 0.0 || previewHeight <= 0.0) {
                throw IllegalArgumentException(
                    "Nieprawidłowy rozmiar podglądu"
                )
            }

            val environment = OrtEnvironment.getEnvironment()

            val modelBytes = reactApplicationContext.assets
                .open("best.onnx")
                .use { it.readBytes() }

            environment.createSession(
                modelBytes,
                OrtSession.SessionOptions()
            ).use { session ->

                val detections = mutableListOf<Detection>()

                for (region in createRegions(imageWidth, imageHeight)) {
                    detections.addAll(
                        detectInRegion(
                            original,
                            region,
                            environment,
                            session
                        )
                    )
                }

                if (detections.isEmpty() && !fromGallery) {
                    promise.reject(
                        "NO_DETECTION",
                        "Nie wykryto składu INCI"
                    )
                    return
                }

                val scanRegion = if (fromGallery) {

                    Region(0, 0, imageWidth, imageHeight, "gallery_full")
                } else {
                    calculateScanRegion(
                        imageWidth,
                        imageHeight,
                        previewWidth.toFloat(),
                        previewHeight.toFloat()
                    )
                }


                val inScanRegion = detections.filter { detection ->
                    overlapFraction(detection, scanRegion) >= 0.20f
                }
                val candidates = if (inScanRegion.isNotEmpty()) {
                    inScanRegion
                } else {
                    detections
                }
                val best = if (candidates.isEmpty()) {
                    Detection(0f, 0f, imageWidth.toFloat(), imageHeight.toFloat(),
                        0f, "gallery_no_detection_fallback")
                } else {
                    selectBestDetection(candidates)
                }

                val marginX = best.width * 0.08f
                val marginY = best.height * 0.08f

                val cropLeft = (best.left - marginX)
                    .roundToInt()
                    .coerceIn(0, imageWidth - 1)

                val cropTop = (best.top - marginY)
                    .roundToInt()
                    .coerceIn(0, imageHeight - 1)

                val cropRight = (best.right + marginX)
                    .roundToInt()
                    .coerceIn(cropLeft + 1, imageWidth)

                val cropBottom = (best.bottom + marginY)
                    .roundToInt()
                    .coerceIn(cropTop + 1, imageHeight)

                val cropWidth = cropRight - cropLeft
                val cropHeight = cropBottom - cropTop

                val cropped = Bitmap.createBitmap(
                    original,
                    cropLeft,
                    cropTop,
                    cropWidth,
                    cropHeight
                ).copy(Bitmap.Config.ARGB_8888, false)

                val cropFile = File(
                    reactApplicationContext.cacheDir,
                    "inci_crop_${System.currentTimeMillis()}.jpg"
                )

                try {
                    FileOutputStream(cropFile).use { stream ->
                        if (!cropped.compress(
                                Bitmap.CompressFormat.JPEG,
                                100,
                                stream
                            )
                        ) {
                            throw IllegalStateException(
                                "Nie udało się zapisać cropa"
                            )
                        }
                    }
                } finally {
                    cropped.recycle()
                }


                val frameMarginX = (scanRegion.right - scanRegion.left) * 0.06f
                val frameMarginY = (scanRegion.bottom - scanRegion.top) * 0.06f
                val frameLeft = (scanRegion.left - frameMarginX).roundToInt()
                    .coerceIn(0, imageWidth - 1)
                val frameTop = (scanRegion.top - frameMarginY).roundToInt()
                    .coerceIn(0, imageHeight - 1)
                val frameRight = (scanRegion.right + frameMarginX).roundToInt()
                    .coerceIn(frameLeft + 1, imageWidth)
                val frameBottom = (scanRegion.bottom + frameMarginY).roundToInt()
                    .coerceIn(frameTop + 1, imageHeight)

                val frameCrop = Bitmap.createBitmap(
                    original,
                    frameLeft,
                    frameTop,
                    frameRight - frameLeft,
                    frameBottom - frameTop
                )
                val frameCropFile = File(
                    reactApplicationContext.cacheDir,
                    "inci_frame_${System.currentTimeMillis()}.jpg"
                )
                try {
                    FileOutputStream(frameCropFile).use { stream ->
                        if (!frameCrop.compress(Bitmap.CompressFormat.JPEG, 95, stream)) {
                            throw IllegalStateException("Nie udalo sie zapisac kadru")
                        }
                    }
                } finally {
                    frameCrop.recycle()
                }

                val response = Arguments.createMap()

                response.putString("cropPath", cropFile.absolutePath)
                response.putString("frameCropPath", frameCropFile.absolutePath)
                response.putInt("detectionsInScanRegion", inScanRegion.size)
                response.putInt("exifOrientation", loaded.exifOrientation)
                response.putInt("rotationApplied", loaded.rotationDegrees)
                response.putString("rotationSource", loaded.rotationSource)
                response.putString("detectionSource", best.source)
                response.putString("scanMode", if (fromGallery) "gallery" else "camera")
                response.putDouble(
                    "confidence",
                    best.confidence.toDouble()
                )

                response.putInt("left", cropLeft)
                response.putInt("top", cropTop)
                response.putInt("right", cropRight)
                response.putInt("bottom", cropBottom)

                response.putInt("imageWidth", imageWidth)
                response.putInt("imageHeight", imageHeight)
                response.putInt("cropWidth", cropWidth)
                response.putInt("cropHeight", cropHeight)

                response.putInt("detectionsFound", detections.size)

                promise.resolve(response)
            }

        } catch (e: Exception) {
            promise.reject(
                "YOLO_ERROR",
                "Błąd detekcji: ${e.message}",
                e
            )
        } finally {
            original?.recycle()
        }
    }

    // aaryjne przygotowanie obrotow cropa dla OCR

    @ReactMethod
    fun rotateCrop(imagePath: String, degrees: Int, promise: Promise) {
        var bitmap: Bitmap? = null
        var rotated: Bitmap? = null
        try {
            if (degrees !in listOf(90, 180, 270)) {
                throw IllegalArgumentException("Dozwolone obroty: 90, 180, 270")
            }
            bitmap = BitmapFactory.decodeFile(imagePath.removePrefix("file://"))
                ?: throw IllegalArgumentException("Nie mozna odczytac cropa")
            val sourceBitmap = bitmap
            val matrix = Matrix().apply { postRotate(degrees.toFloat()) }
            val rotatedBitmap = Bitmap.createBitmap(
                sourceBitmap, 0, 0,
                sourceBitmap.width, sourceBitmap.height,
                matrix, true
            )
            rotated = rotatedBitmap
            val file = File(
                reactApplicationContext.cacheDir,
                "inci_rot_${degrees}_${System.nanoTime()}.jpg"
            )
            FileOutputStream(file).use { stream ->
                if (!rotatedBitmap.compress(Bitmap.CompressFormat.JPEG, 95, stream)) {
                    throw IllegalStateException("Blad zapisu obroconego cropa")
                }
            }
            promise.resolve(file.absolutePath)
        } catch (e: Exception) {
            promise.reject("CROP_ROTATION_ERROR", "Nie udalo sie obrocic obrazu", e)
        } finally {
            if (rotated != null && rotated !== bitmap && !rotated.isRecycled) {
                rotated.recycle()
            }
            if (bitmap != null && !bitmap.isRecycled) bitmap.recycle()
        }
    }


    private fun calculateScanRegion(
        imageWidth: Int,
        imageHeight: Int,
        previewWidth: Float,
        previewHeight: Float
    ): Region {
        val scale = max(previewWidth / imageWidth, previewHeight / imageHeight)
        val offsetX = (imageWidth * scale - previewWidth) / 2f
        val offsetY = (imageHeight * scale - previewHeight) / 2f

        val left = ((previewWidth * 0.05f + offsetX) / scale)
            .roundToInt().coerceIn(0, imageWidth - 1)
        val top = ((previewHeight * 0.10f + offsetY) / scale)
            .roundToInt().coerceIn(0, imageHeight - 1)
        val right = ((previewWidth * 0.95f + offsetX) / scale)
            .roundToInt().coerceIn(left + 1, imageWidth)
        val bottom = ((previewHeight * 0.90f + offsetY) / scale)
            .roundToInt().coerceIn(top + 1, imageHeight)
        return Region(left, top, right, bottom, "scan_frame")
    }

    private fun overlapFraction(detection: Detection, frame: Region): Float {
        val overlapW = max(0f,
            min(detection.right, frame.right.toFloat()) -
                max(detection.left, frame.left.toFloat())
        )
        val overlapH = max(0f,
            min(detection.bottom, frame.bottom.toFloat()) -
                max(detection.top, frame.top.toFloat())
        )
        return (overlapW * overlapH) / max(1f, detection.area)
    }


    private data class LoadedPhoto(
        val bitmap: Bitmap,
        val exifOrientation: Int,
        val rotationDegrees: Int,
        val rotationSource: String
    )

    private fun loadOrientedBitmap(
        path: String,
        photoOrientation: String
    ): LoadedPhoto {
        val raw = BitmapFactory.decodeFile(path)
            ?: throw IllegalArgumentException("Nie mozna odczytac zdjecia")

        try {
            val exifOrientation = try {
                ExifInterface(path).getAttributeInt(
                    ExifInterface.TAG_ORIENTATION,
                    ExifInterface.ORIENTATION_UNDEFINED
                )
            } catch (_: Exception) {
                ExifInterface.ORIENTATION_UNDEFINED
            }

            var degrees = 0
            var flipped = false
            var source = "exif"

            when (exifOrientation) {
                ExifInterface.ORIENTATION_ROTATE_90 -> degrees = 90
                ExifInterface.ORIENTATION_ROTATE_180 -> degrees = 180
                ExifInterface.ORIENTATION_ROTATE_270 -> degrees = 270
                ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> flipped = true
                ExifInterface.ORIENTATION_FLIP_VERTICAL -> {
                    degrees = 180
                    flipped = true
                }
                ExifInterface.ORIENTATION_TRANSPOSE -> {
                    degrees = 90
                    flipped = true
                }
                ExifInterface.ORIENTATION_TRANSVERSE -> {
                    degrees = 270
                    flipped = true
                }
                else -> {

                    source = "photoOrientation-fallback"
                    when {
                        photoOrientation == "portrait" && raw.width > raw.height ->
                            degrees = 90
                        photoOrientation == "portrait-upside-down" && raw.width > raw.height ->
                            degrees = 270
                        photoOrientation == "landscape-left" && raw.height > raw.width ->
                            degrees = 270
                        photoOrientation == "landscape-right" && raw.height > raw.width ->
                            degrees = 90
                        else -> {
                            degrees = 0
                            source = "pixels-already-oriented"
                        }
                    }
                }
            }

            if (degrees == 0 && !flipped) {
                return LoadedPhoto(raw, exifOrientation, 0, source)
            }

            val matrix = Matrix()
            if (flipped) matrix.postScale(-1f, 1f)
            if (degrees != 0) matrix.postRotate(degrees.toFloat())

            val corrected = Bitmap.createBitmap(
                raw, 0, 0, raw.width, raw.height, matrix, true
            )
            if (corrected !== raw) raw.recycle()

            return LoadedPhoto(corrected, exifOrientation, degrees, source)
        } catch (e: Exception) {
            if (!raw.isRecycled) raw.recycle()
            throw e
        }
    }

    private fun createRegions(
        width: Int,
        height: Int
    ): List<Region> {
        val tileWidth = max(
            1,
            (width * 0.65f).roundToInt()
        ).coerceAtMost(width)

        val tileHeight = max(
            1,
            (height * 0.65f).roundToInt()
        ).coerceAtMost(height)

        val rightStart = width - tileWidth
        val bottomStart = height - tileHeight

        return listOf(
            Region(0, 0, width, height, "full"),
            Region(0, 0, tileWidth, tileHeight, "top_left"),
            Region(rightStart, 0, width, tileHeight, "top_right"),
            Region(0, bottomStart, tileWidth, height, "bottom_left"),
            Region(rightStart, bottomStart, width, height, "bottom_right")
        )
    }

  private fun selectBestDetection(
      detections: List<Detection>
  ): Detection {

      val highestConfidence = detections.maxOf {
          it.confidence
      }

      val candidates = detections.filter {
          it.confidence >= highestConfidence - 0.15f
      }

      return candidates.maxWithOrNull(
          compareBy<Detection> { it.area }
              .thenBy { it.confidence }
      ) ?: detections.first()
  }

    private fun detectInRegion(
        original: Bitmap,
        region: Region,
        environment: OrtEnvironment,
        session: OrtSession
    ): List<Detection> {

        val regionWidth = region.right - region.left
        val regionHeight = region.bottom - region.top

        val regionBitmap = Bitmap.createBitmap(
            original,
            region.left,
            region.top,
            regionWidth,
            regionHeight
        ).copy(Bitmap.Config.ARGB_8888, false)

        try {
            val scale = min(
                inputSize.toFloat() / regionWidth,
                inputSize.toFloat() / regionHeight
            )

            val resizedWidth =
                (regionWidth * scale).roundToInt()

            val resizedHeight =
                (regionHeight * scale).roundToInt()

            val resizedBitmap = Bitmap.createScaledBitmap(
                regionBitmap,
                resizedWidth,
                resizedHeight,
                true
            ).copy(Bitmap.Config.ARGB_8888, false)

            try {
                val letterbox = Bitmap.createBitmap(
                    inputSize,
                    inputSize,
                    Bitmap.Config.ARGB_8888
                )

                try {
                    val canvas = Canvas(letterbox)
                    canvas.drawColor(Color.rgb(114, 114, 114))

                    val padX = (inputSize - resizedWidth) / 2f
                    val padY = (inputSize - resizedHeight) / 2f

                    canvas.drawBitmap(
                        resizedBitmap,
                        padX,
                        padY,
                        Paint(Paint.FILTER_BITMAP_FLAG)
                    )

                    val pixels = IntArray(inputSize * inputSize)

                    letterbox.getPixels(
                        pixels,
                        0,
                        inputSize,
                        0,
                        0,
                        inputSize,
                        inputSize
                    )

                    val channelSize = inputSize * inputSize
                    val inputData = FloatArray(3 * channelSize)

                    for (i in pixels.indices) {
                        val pixel = pixels[i]

                        inputData[i] =
                            ((pixel shr 16) and 0xFF) / 255f

                        inputData[channelSize + i] =
                            ((pixel shr 8) and 0xFF) / 255f

                        inputData[2 * channelSize + i] =
                            (pixel and 0xFF) / 255f
                    }

                    OnnxTensor.createTensor(
                        environment,
                        FloatBuffer.wrap(inputData),
                        longArrayOf(1, 3, 640, 640)
                    ).use { tensor ->

                        session.run(
                            mapOf("images" to tensor)
                        ).use { result ->

                            @Suppress("UNCHECKED_CAST")
                            val output = result[0].value
                                as Array<Array<FloatArray>>

                            val predictions = output[0]

                            val detections = mutableListOf<Detection>()

                            for (i in predictions[4].indices) {
                                val confidence = predictions[4][i]

                                if (confidence < confidenceThreshold) {
                                    continue
                                }

                                val x = predictions[0][i]
                                val y = predictions[1][i]
                                val w = predictions[2][i]
                                val h = predictions[3][i]

                                val left = (
                                    (x - w / 2f - padX) / scale +
                                        region.left
                                    ).coerceIn(
                                        0f,
                                        original.width.toFloat()
                                    )

                                val top = (
                                    (y - h / 2f - padY) / scale +
                                        region.top
                                    ).coerceIn(
                                        0f,
                                        original.height.toFloat()
                                    )

                                val right = (
                                    (x + w / 2f - padX) / scale +
                                        region.left
                                    ).coerceIn(
                                        0f,
                                        original.width.toFloat()
                                    )

                                val bottom = (
                                    (y + h / 2f - padY) / scale +
                                        region.top
                                    ).coerceIn(
                                        0f,
                                        original.height.toFloat()
                                    )

                                if (right <= left || bottom <= top) {
                                    continue
                                }


                                //  czy ramka YOLO dotyka wewnętrznej krawędzi fragmentu poza którą istnieje dalsza część zdjęcia

                                if (region.name != "full") {
                                    val tolerance = 5f

                                    val touchesLeft =
                                        region.left > 0 &&
                                        left <= region.left + tolerance

                                    val touchesTop =
                                        region.top > 0 &&
                                        top <= region.top + tolerance

                                    val touchesRight =
                                        region.right < original.width &&
                                        right >= region.right - tolerance

                                    val touchesBottom =
                                        region.bottom < original.height &&
                                        bottom >= region.bottom - tolerance

                                    if (
                                        touchesLeft ||
                                        touchesTop ||
                                        touchesRight ||
                                        touchesBottom
                                    ) {
                                        continue
                                    }
                                }

                                detections.add(
                                    Detection(
                                        left,
                                        top,
                                        right,
                                        bottom,
                                        confidence,
                                        region.name
                                    )
                                )
                            }


                            return detections
                                .sortedByDescending {
                                    it.confidence
                                }
                                .take(30)
                        }
                    }

                } finally {
                    letterbox.recycle()
                }

            } finally {
                resizedBitmap.recycle()
            }

        } finally {
            regionBitmap.recycle()
        }
    }
}
