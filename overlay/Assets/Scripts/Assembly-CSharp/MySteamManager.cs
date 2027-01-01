using UnityEngine;

internal class MySteamManager : MonoBehaviour
{
	private void Awake()
	{
		DontDestroyOnLoad(gameObject);
	}

	public static string GetSteamUILanguage() => "english";

	public static void SetAchievement(string id) { }

	public static void StoreStats() { }
}
