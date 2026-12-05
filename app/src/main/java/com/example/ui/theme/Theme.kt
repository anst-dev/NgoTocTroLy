package com.example.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

private val NgoTocLightColorScheme = lightColorScheme(
    primary = LacquerRed,
    onPrimary = Color.White,
    primaryContainer = LacquerRedContainer,
    onPrimaryContainer = OnLacquerRedContainer,
    secondary = AntiqueGold,
    onSecondary = Color.White,
    secondaryContainer = AntiqueGoldLight,
    onSecondaryContainer = OnAntiqueGoldContainer,
    tertiary = JadeHeritage,
    onTertiary = Color.White,
    tertiaryContainer = JadeContainer,
    onTertiaryContainer = OnJadeContainer,
    background = ParchmentBg,
    onBackground = TeakInk,
    surface = ParchmentSurface,
    onSurface = TeakInk,
    surfaceVariant = ParchmentVariant,
    onSurfaceVariant = TeakInkSecondary,
    outline = WarmBorder,
    outlineVariant = Color(0xFFE7DBC9),
    error = ErrorCrimson,
    onError = Color.White,
    errorContainer = ErrorContainerLight,
    onErrorContainer = Color(0xFF410E0B)
)

private val NgoTocDarkColorScheme = darkColorScheme(
    primary = DarkLacquerPrimary,
    onPrimary = DarkOnLacquerPrimary,
    primaryContainer = DarkLacquerContainer,
    onPrimaryContainer = DarkOnLacquerContainer,
    secondary = DarkGoldSecondary,
    onSecondary = DarkOnGoldSecondary,
    secondaryContainer = DarkGoldContainer,
    onSecondaryContainer = DarkOnGoldContainer,
    tertiary = DarkJadeTertiary,
    onTertiary = DarkOnJadeTertiary,
    tertiaryContainer = DarkJadeContainer,
    onTertiaryContainer = DarkOnJadeContainer,
    background = DarkEbonyBg,
    onBackground = DarkIvoryText,
    surface = DarkEbonySurface,
    onSurface = DarkIvoryText,
    surfaceVariant = DarkEbonyVariant,
    onSurfaceVariant = DarkIvoryMuted,
    outline = DarkWarmBorder,
    outlineVariant = Color(0xFF362B23),
    error = Color(0xFFF2B8B5),
    onError = Color(0xFF601410)
)

private val NgoTocShapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(18.dp),
    large = RoundedCornerShape(24.dp),
    extraLarge = RoundedCornerShape(30.dp)
)

@Composable
fun NgoTocTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    largeTextMode: Boolean = false,
    content: @Composable () -> Unit
) {
    val colorScheme = if (darkTheme) NgoTocDarkColorScheme else NgoTocLightColorScheme
    val typography = remember(largeTextMode) { buildNgoTocTypography(largeTextMode) }

    MaterialTheme(
        colorScheme = colorScheme,
        typography = typography,
        shapes = NgoTocShapes,
        content = content
    )
}
