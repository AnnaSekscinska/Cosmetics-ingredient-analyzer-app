package com.untitled

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.ReadableType
import org.json.JSONArray
import java.util.Locale


class InciRatingModule(
    reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "InciRatingModule"

    private data class IngredientRatings(
        val safety: Int,
        val allergy: Int
    )


    private val database: Map<String, IngredientRatings> by lazy(LazyThreadSafetyMode.SYNCHRONIZED) {
        val jsonText = reactApplicationContext.assets
            .open("skincoda_5_pol-8.json")
            .bufferedReader(Charsets.UTF_8)
            .use { it.readText() }

        val rows = JSONArray(jsonText)
        val result = HashMap<String, IngredientRatings>(rows.length())

        for (i in 0 until rows.length()) {
            val row = rows.optJSONObject(i) ?: continue
            val name = row.optString("nazwa", "").trim()
            if (name.isEmpty()) continue

            result[normalizeName(name)] = IngredientRatings(
                safety = row.optInt("ocena", 0),
                allergy = row.optInt("alergennosc", 0)
            )
        }
        result
    }

    private fun normalizeName(name: String): String =
        name.trim().uppercase(Locale.ROOT).replace(Regex("\\s+"), " ")


    @ReactMethod
    fun calculateScores(entries: ReadableArray, promise: Promise) {
        try {
            val valuesSafety = ArrayList<Int>(entries.size())
            val valuesAllergy = ArrayList<Int>(entries.size())
            var unrecognizedCount = 0

            for (i in 0 until entries.size()) {
                val record: IngredientRatings? = when (entries.getType(i)) {
                    ReadableType.Map -> ratingsFromMap(entries.getMap(i))
                    ReadableType.String -> {
                        val name = entries.getString(i)
                        if (name.isNullOrBlank()) null else database[normalizeName(name)]
                    }
                    else -> null
                }

                if (record == null) unrecognizedCount++
                valuesSafety.add(record?.safety ?: 0)
                valuesAllergy.add(record?.allergy ?: 0)
            }

            val safetyScore = calculateCategoryAverage(valuesSafety)
            val allergyScore = calculateCategoryAverage(valuesAllergy)
            val overallScore = if (safetyScore == -1.0 || allergyScore == -1.0) {
                -1.0
            } else {
                (safetyScore + allergyScore) / 2.0
            }

            val response = Arguments.createMap().apply {
                putDouble("safetyScore", safetyScore)
                putDouble("allergyScore", allergyScore)
                putDouble("overallScore", overallScore)
                putString("safetyLevel", level(safetyScore))
                putString("allergyLevel", level(allergyScore))
                putString("overallLevel", level(overallScore))
                putInt("totalCount", entries.size())
                putInt("unrecognizedCount", unrecognizedCount)
                putInt("zeroSafetyCount", valuesSafety.count { it == 0 })
                putInt("zeroAllergyCount", valuesAllergy.count { it == 0 })
            }
            promise.resolve(response)
        } catch (e: Exception) {

            promise.reject(
                "INCI_RATING_ERROR",
                "Błąd obliczania ocen: ${e.message ?: e.javaClass.simpleName}",
                e
            )
        }
    }

    private fun ratingsFromMap(entry: ReadableMap?): IngredientRatings? {
        if (entry == null) return null
        return IngredientRatings(
            safety = readScore(entry, "ocena"),
            allergy = readScore(entry, "alergennosc")
        )
    }

    private fun readScore(entry: ReadableMap, key: String): Int {
        if (!entry.hasKey(key) || entry.isNull(key)) return 0
        if (entry.getType(key) != ReadableType.Number) return 0

        val value = entry.getDouble(key)
        if (!value.isFinite()) return 0

        val result = value.toInt()
        return if (value == result.toDouble() && result in setOf(0, 1, 5, 10)) {
            result
        } else {
            0
        }
    }

    private fun calculateCategoryAverage(values: List<Int>): Double {
        if (values.isEmpty()) return -1.0

        val zeroCount = values.count { it == 0 }
        if (zeroCount * 2 > values.size) return -1.0


        return values.sumOf { it.toDouble() } / values.size
    }

    private fun level(score: Double): String = when {
        score == -1.0 -> "unavailable"
        score > 6.0 -> "bad"
        score >= 5.0 -> "medium"
        else -> "good"
    }
}
