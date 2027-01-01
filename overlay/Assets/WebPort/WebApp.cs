using System.Collections.Generic;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.SceneManagement;

public static class WebApp
{
#if UNITY_WEBGL && !UNITY_EDITOR
	[DllImport("__Internal")] public static extern void SyncFiles();
	[DllImport("__Internal")] public static extern bool IsLite();
#else
	public static void SyncFiles() { }
	public static bool IsLite() => false;
#endif

	private static readonly Dictionary<string, GameObject> found = new Dictionary<string, GameObject>();

	public static GameObject Find(string name)
	{
		if (found.TryGetValue(name, out GameObject thing) && thing != null && thing.activeInHierarchy)
		{
			return thing;
		}
		return found[name] = GameObject.Find(name);
	}

	[RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
	private static void Setup()
	{
		Application.targetFrameRate = -1;
		Application.runInBackground = true;
		Time.maximumDeltaTime = IsLite() ? 0.034f : 0.05f;
		Debug.unityLogger.filterLogType = LogType.Warning;
		SceneManager.sceneLoaded += (scene, mode) => found.Clear();
	}
}
