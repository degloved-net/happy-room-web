using UnityEngine;

public class WebPrefs : MonoBehaviour
{
	private const float DELAY = 0.5f;

	private static WebPrefs saver;

	private float saveAt;

	public static void Save()
	{
		if (saver == null)
		{
			saver = new GameObject("WebPrefs").AddComponent<WebPrefs>();
			DontDestroyOnLoad(saver.gameObject);
		}
		saver.saveAt = Time.unscaledTime + DELAY;
		saver.enabled = true;
	}

	private void Update()
	{
		if (Time.unscaledTime >= saveAt)
		{
			PlayerPrefs.Save();
			enabled = false;
		}
	}
}
