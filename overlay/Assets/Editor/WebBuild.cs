using System.Linq;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.Rendering;
using UnityEngine.Rendering;

public static class WebBuild
{
	public static void Build()
	{
		string[] args = System.Environment.GetCommandLineArgs();

		PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.WebGL, false);
		PlayerSettings.SetGraphicsAPIs(BuildTarget.WebGL, new[] { GraphicsDeviceType.OpenGLES3 });
		PlayerSettings.SetManagedStrippingLevel(BuildTargetGroup.WebGL, ManagedStrippingLevel.Low);
		PlayerSettings.SplashScreen.show = false;
		PlayerSettings.stripEngineCode = true;
		PlayerSettings.runInBackground = true;
		PlayerSettings.SetAdditionalIl2CppArgs("--enable-divide-by-zero-check");
		PlayerSettings.WebGL.exceptionSupport = args.Contains("-webTraces")
			? WebGLExceptionSupport.FullWithStacktrace : WebGLExceptionSupport.FullWithoutStacktrace;
		PlayerSettings.WebGL.emscriptenArgs = "-s MEMORY_GROWTH_LINEAR_STEP=16777216" + (args.Contains("-webNames") ? " --profiling-funcs" : "");
		PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Disabled;
		PlayerSettings.WebGL.decompressionFallback = false;
		PlayerSettings.WebGL.dataCaching = false;
		PlayerSettings.WebGL.powerPreference = WebGLPowerPreference.HighPerformance;
		PlayerSettings.WebGL.template = "PROJECT:HappyRoom";
		EditorUserBuildSettings.webGLBuildSubtarget = WebGLTextureSubtarget.DXT;

		foreach (GraphicsTier tier in new[] { GraphicsTier.Tier1, GraphicsTier.Tier2, GraphicsTier.Tier3 })
		{
			EditorGraphicsSettings.SetTierSettings(BuildTargetGroup.WebGL, tier,
				EditorGraphicsSettings.GetTierSettings(BuildTargetGroup.Standalone, tier));
		}

		BuildReport report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
		{
			scenes = EditorBuildSettings.scenes.Where(s => s.enabled).Select(s => s.path).ToArray(),
			target = BuildTarget.WebGL,
			locationPathName = args[System.Array.IndexOf(args, "-webOutput") + 1],
			options = BuildOptions.UncompressedAssetBundle
		});
		EditorApplication.Exit(report.summary.result == BuildResult.Succeeded ? 0 : 1);
	}
}
