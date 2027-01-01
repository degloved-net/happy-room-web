using UnityEngine;

public class IAPManager : MonoBehaviour
{
	private void Awake()
	{
		DontDestroyOnLoad(gameObject);
	}

	public static bool HasFullVersion() => GameSave.GetBoughtFullVersion();

	public void RestorePurchases() { }
}
